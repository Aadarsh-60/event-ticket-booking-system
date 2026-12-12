import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { ConflictError, UnauthorizedError } from '../domain/errors';
import type { AuthTokenPayload, PublicUser, User } from '../domain/types';
import type { IUserRepository } from '../repositories/interfaces';

export interface AuthServiceOptions {
  jwtSecret: string;
  jwtExpiresIn: string;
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
}

// Pre-computed dummy bcrypt hash used to equalize login response timing when user email does not exist.
const DUMMY_PASSWORD_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8z1J6n3f8P6nQ6Q7G7rU0N2z7m7e9e';

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export class AuthService {
  private readonly saltRounds: number;

  constructor(
    private readonly userRepository: IUserRepository,
    private readonly options: AuthServiceOptions
  ) {
    this.saltRounds = options.saltRounds ?? 10;
  }

  public async register(dto: RegisterDto): Promise<AuthResponse> {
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

    const token = this.signToken(created);
    return {
      user: toPublicUser(created),
      token,
    };
  }

  public async login(dto: LoginDto): Promise<AuthResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    const hashToCompare = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
    const isMatch = await bcrypt.compare(dto.password, hashToCompare);

    if (!user || !isMatch) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const token = this.signToken(user);
    return {
      user: toPublicUser(user),
      token,
    };
  }

  public verifyToken(token: string): AuthTokenPayload {
    try {
      const decoded = jwt.verify(token, this.options.jwtSecret) as jwt.JwtPayload;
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
      };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      throw new UnauthorizedError('Invalid or expired authentication token');
    }
  }

  private signToken(user: User): string {
    const payload: AuthTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    const signOptions: SignOptions = {
      expiresIn: this.options.jwtExpiresIn as SignOptions['expiresIn'],
    };
    return jwt.sign(payload, this.options.jwtSecret, signOptions);
  }
}
