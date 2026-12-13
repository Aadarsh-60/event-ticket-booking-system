import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { ConflictError, NotFoundError, UnauthorizedError } from '../domain/errors';
import type {
  AuthTokenPayload,
  PublicUser,
  SessionClientMetadata,
  User,
} from '../domain/types';
import type {
  ISessionRepository,
  IUserRepository,
  UpdateUserProfileInput,
} from '../repositories/interfaces';

export interface AuthServiceOptions {
  jwtSecret: string;
  jwtExpiresIn: string;
  refreshTokenExpiresDays?: number;
  saltRounds?: number;
}

export interface RegisterDto {
  name: string;
  email: string;
  password: string;
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: PublicUser;
  token: string;
  accessToken?: string;
  expiresIn?: string;
  refreshToken?: string;
}

export interface UpdateProfileDto {
  name?: string;
  currentPassword?: string;
  newPassword?: string;
}

// Pre-computed dummy bcrypt hash used to equalize login response timing when user email does not exist.
const DUMMY_PASSWORD_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8z1J6n3f8P6nQ6Q7G7rU0N2z7m7e9e';

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
  };
}

export class AuthService {
  private readonly saltRounds: number;
  private readonly refreshTokenExpiresDays: number;
  private readonly inFlightRefreshes = new Map<string, Promise<AuthResponse>>();

  constructor(
    private readonly userRepository: IUserRepository,
    private readonly options: AuthServiceOptions,
    private readonly sessionRepository?: ISessionRepository
  ) {
    this.saltRounds = options.saltRounds ?? 10;
    this.refreshTokenExpiresDays = options.refreshTokenExpiresDays ?? 7;
  }

  public async register(
    dto: RegisterDto,
    metadata?: SessionClientMetadata
  ): Promise<AuthResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.saltRounds);

    // Public registration always assigns standard 'user' role to prevent privilege escalation.
    const created = await this.userRepository.create({
      id: crypto.randomUUID(),
      name: dto.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'user',
    });

    return this.buildSessionResponse(created, metadata);
  }

  public async login(
    dto: LoginDto,
    metadata?: SessionClientMetadata
  ): Promise<AuthResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    const hashToCompare = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
    const isMatch = await bcrypt.compare(dto.password, hashToCompare);

    if (!user || !isMatch) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedError('User account has been disabled');
    }

    return this.buildSessionResponse(user, metadata);
  }

  /**
   * Rotates a refresh token atomically while coalescing concurrent in-flight requests
   * using the same token to prevent spurious reuse revocations across parallel calls.
   */
  public async refreshSession(
    rawRefreshToken: string,
    metadata?: SessionClientMetadata
  ): Promise<AuthResponse> {
    if (!this.sessionRepository) {
      throw new UnauthorizedError('Refresh sessions are not configured');
    }

    const trimmed = typeof rawRefreshToken === 'string' ? rawRefreshToken.trim() : '';
    if (trimmed.length < 16) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    const tokenHash = this.hashRefreshToken(trimmed);
    const inFlight = this.inFlightRefreshes.get(tokenHash);
    if (inFlight) {
      return inFlight;
    }

    const promise = this.performRefreshRotation(tokenHash, metadata).finally(() => {
      this.inFlightRefreshes.delete(tokenHash);
    });
    this.inFlightRefreshes.set(tokenHash, promise);
    return promise;
  }

  public async logout(userId: string): Promise<void> {
    await this.logoutAll(userId);
  }

  public async logoutAll(userId: string): Promise<void> {
    await this.userRepository.incrementTokenVersion(userId);
    if (this.sessionRepository) {
      await this.sessionRepository.revokeAllForUser(userId);
    }
  }

  public async logoutByRefreshToken(rawRefreshToken: string): Promise<void> {
    if (!this.sessionRepository) {
      return;
    }
    const trimmed = rawRefreshToken.trim();
    if (!trimmed) {
      return;
    }
    await this.sessionRepository.revokeByTokenHash(this.hashRefreshToken(trimmed));
  }

  public async logoutSessionFamily(familyId: string): Promise<void> {
    if (!this.sessionRepository || !familyId.trim()) {
      return;
    }
    await this.sessionRepository.revokeFamily(familyId.trim());
  }

  public async getProfile(userId: string): Promise<PublicUser> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }
    return toPublicUser(user);
  }

  public async updateProfile(userId: string, dto: UpdateProfileDto): Promise<PublicUser> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User account not found');
    }

    const patch: UpdateUserProfileInput = {};
    if (dto.name !== undefined) {
      patch.name = dto.name.trim();
    }

    if (dto.newPassword !== undefined) {
      if (!dto.currentPassword) {
        throw new UnauthorizedError('Current password is required to change your password');
      }
      const isMatch = await bcrypt.compare(dto.currentPassword, user.passwordHash);
      if (!isMatch) {
        throw new UnauthorizedError('Current password is incorrect');
      }
      patch.passwordHash = await bcrypt.hash(dto.newPassword, this.saltRounds);
    }

    const updated = await this.userRepository.updateProfile(userId, patch);
    if (!updated) {
      throw new NotFoundError('User account not found');
    }
    return toPublicUser(updated);
  }

  public verifyToken(token: string): AuthTokenPayload {
    try {
      const decoded = jwt.verify(token, this.options.jwtSecret, {
        algorithms: ['HS256'],
      }) as jwt.JwtPayload;
      if (
        !decoded ||
        typeof decoded.sub !== 'string' ||
        typeof decoded.email !== 'string' ||
        (decoded.role !== 'user' && decoded.role !== 'admin')
      ) {
        throw new UnauthorizedError('Invalid authentication token');
      }

      return {
        sub: decoded.sub,
        email: decoded.email,
        role: decoded.role,
        tokenVersion:
          typeof decoded.tokenVersion === 'number' ? decoded.tokenVersion : undefined,
        ...(typeof decoded.sid === 'string' ? { sid: decoded.sid } : {}),
      };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      throw new UnauthorizedError('Invalid or expired authentication token');
    }
  }

  /**
   * Verifies JWT cryptographic validity and ensures the user still exists,
   * remains active, and matches the server-side session tokenVersion.
   */
  public async authenticateToken(token: string): Promise<AuthTokenPayload> {
    const payload = this.verifyToken(token);
    const user = await this.userRepository.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedError('Authentication session is no longer valid');
    }

    if (!user.isActive) {
      throw new UnauthorizedError('User account has been disabled');
    }

    if (payload.tokenVersion === undefined || payload.tokenVersion !== user.tokenVersion) {
      throw new UnauthorizedError('Session has been revoked. Please sign in again.');
    }

    if (payload.sid && this.sessionRepository) {
      const familyActive = await this.sessionRepository.isFamilyActive(payload.sid, user.id);
      if (!familyActive) {
        throw new UnauthorizedError('Session has been revoked. Please sign in again.');
      }
    }

    return {
      sub: user.id,
      email: user.email,
      role: user.role,
      ...(payload.sid ? { sid: payload.sid } : {}),
    };
  }

  private async buildSessionResponse(
    user: User,
    metadata?: SessionClientMetadata
  ): Promise<AuthResponse> {
    let familyId: string | undefined;
    let refreshToken: string | undefined;

    if (this.sessionRepository) {
      familyId = crypto.randomUUID();
      refreshToken = crypto.randomBytes(48).toString('base64url');
      await this.sessionRepository.createSession({
        id: crypto.randomUUID(),
        familyId,
        userId: user.id,
        tokenHash: this.hashRefreshToken(refreshToken),
        expiresAt: this.computeRefreshExpiryIso(),
        userAgent: metadata?.userAgent ?? null,
        ipAddress: metadata?.ipAddress ?? null,
      });
    }

    const token = this.signToken(user, familyId);
    return {
      user: toPublicUser(user),
      token,
      accessToken: token,
      expiresIn: this.options.jwtExpiresIn,
      ...(refreshToken ? { refreshToken } : {}),
    };
  }

  private async performRefreshRotation(
    tokenHash: string,
    metadata?: SessionClientMetadata
  ): Promise<AuthResponse> {
    const newId = crypto.randomUUID();
    const newRefreshToken = crypto.randomBytes(48).toString('base64url');
    const result = await this.sessionRepository!.rotateSession({
      tokenHash,
      newId,
      newTokenHash: this.hashRefreshToken(newRefreshToken),
      newExpiresAt: this.computeRefreshExpiryIso(),
      userAgent: metadata?.userAgent ?? null,
      ipAddress: metadata?.ipAddress ?? null,
    });

    if (result.status === 'not_found') {
      throw new UnauthorizedError('Invalid refresh token');
    }
    if (result.status === 'expired') {
      throw new UnauthorizedError('Refresh token expired. Please sign in again.');
    }
    if (result.status === 'reused') {
      throw new UnauthorizedError('Refresh token reuse detected. Session revoked.');
    }

    const user = await this.userRepository.findById(result.session.userId);
    if (!user) {
      await this.sessionRepository!.revokeFamily(result.session.familyId);
      throw new UnauthorizedError('Authentication session is no longer valid');
    }
    if (!user.isActive) {
      await this.sessionRepository!.revokeFamily(result.session.familyId);
      throw new UnauthorizedError('User account has been disabled');
    }

    const token = this.signToken(user, result.session.familyId);
    return {
      user: toPublicUser(user),
      token,
      accessToken: token,
      expiresIn: this.options.jwtExpiresIn,
      refreshToken: newRefreshToken,
    };
  }

  private hashRefreshToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  private computeRefreshExpiryIso(): string {
    return new Date(
      Date.now() + this.refreshTokenExpiresDays * 24 * 60 * 60 * 1000
    ).toISOString();
  }

  private signToken(user: User, sessionFamilyId?: string): string {
    const payload: AuthTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
      ...(sessionFamilyId ? { sid: sessionFamilyId } : {}),
    };
    const signOptions: SignOptions = {
      algorithm: 'HS256',
      expiresIn: this.options.jwtExpiresIn as SignOptions['expiresIn'],
      jwtid: crypto.randomUUID(),
    };
    return jwt.sign(payload, this.options.jwtSecret, signOptions);
  }
}
