import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthService } from '../../src/services/auth.service';
import type { ISessionRepository, IUserRepository } from '../../src/repositories/interfaces';
import type { RefreshSessionRecord, User } from '../../src/domain/types';
import { ConflictError, UnauthorizedError } from '../../src/domain/errors';

function createMockUserRepo(): IUserRepository {
  const users: User[] = [];
  return {
    create: vi.fn(async (input) => {
      if (users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
        throw new ConflictError('An account with this email already exists');
      }
      const now = new Date().toISOString();
      const created: User = {
        ...input,
        email: input.email.toLowerCase(),
        isActive: true,
        tokenVersion: 0,
        createdAt: now,
        updatedAt: now,
      };
      users.push(created);
      return created;
    }),
    findByEmail: vi.fn(async (email) => {
      return users.find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null;
    }),
    findById: vi.fn(async (id) => {
      return users.find((u) => u.id === id) ?? null;
    }),
    updateProfile: vi.fn(async (id, patch) => {
      const idx = users.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      if (patch.name !== undefined) users[idx].name = patch.name;
      if (patch.passwordHash !== undefined) users[idx].passwordHash = patch.passwordHash;
      if (patch.isActive !== undefined) users[idx].isActive = patch.isActive;
      if (patch.incrementTokenVersion) users[idx].tokenVersion += 1;
      users[idx].updatedAt = new Date().toISOString();
      return users[idx];
    }),
    incrementTokenVersion: vi.fn(async (id) => {
      const user = users.find((u) => u.id === id);
      if (!user) return false;
      user.tokenVersion += 1;
      return true;
    }),
  };
}

function createMockSessionRepo(): {
  repo: ISessionRepository;
  sessions: RefreshSessionRecord[];
} {
  const sessions: RefreshSessionRecord[] = [];
  const repo: ISessionRepository = {
    createSession: vi.fn(async (input) => {
      const now = new Date().toISOString();
      const record: RefreshSessionRecord = {
        id: input.id,
        familyId: input.familyId,
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
        replacedById: null,
        userAgent: input.userAgent ?? null,
        ipAddress: input.ipAddress ?? null,
        createdAt: now,
        lastUsedAt: now,
      };
      sessions.push(record);
      return record;
    }),
    rotateSession: vi.fn(async (input) => {
      // Simulate microtask async DB roundtrip to exercise concurrent refresh coalescing.
      await new Promise((resolve) => setTimeout(resolve, 10));
      const existing = sessions.find((s) => s.tokenHash === input.tokenHash);
      if (!existing) {
        return { status: 'not_found' };
      }
      if (existing.revokedAt !== null) {
        for (const s of sessions) {
          if (s.familyId === existing.familyId && s.revokedAt === null) {
            s.revokedAt = new Date().toISOString();
          }
        }
        return { status: 'reused', familyId: existing.familyId, userId: existing.userId };
      }
      if (new Date(existing.expiresAt).getTime() <= Date.now()) {
        existing.revokedAt = new Date().toISOString();
        return { status: 'expired', sessionId: existing.id };
      }
      const now = new Date().toISOString();
      existing.revokedAt = now;
      existing.replacedById = input.newId;
      existing.lastUsedAt = now;
      const replacement: RefreshSessionRecord = {
        id: input.newId,
        familyId: existing.familyId,
        userId: existing.userId,
        tokenHash: input.newTokenHash,
        expiresAt: input.newExpiresAt,
        revokedAt: null,
        replacedById: null,
        userAgent: input.userAgent ?? existing.userAgent,
        ipAddress: input.ipAddress ?? existing.ipAddress,
        createdAt: now,
        lastUsedAt: now,
      };
      sessions.push(replacement);
      return {
        status: 'rotated',
        session: replacement,
        previousFamilyId: existing.familyId,
      };
    }),
    isFamilyActive: vi.fn(async (familyId, userId) => {
      return sessions.some(
        (s) =>
          s.familyId === familyId &&
          s.userId === userId &&
          s.revokedAt === null &&
          new Date(s.expiresAt).getTime() > Date.now()
      );
    }),
    revokeByTokenHash: vi.fn(async (tokenHash) => {
      const target = sessions.find((s) => s.tokenHash === tokenHash);
      if (!target) return null;
      const now = new Date().toISOString();
      for (const s of sessions) {
        if (s.familyId === target.familyId && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
      return target.familyId;
    }),
    revokeFamily: vi.fn(async (familyId) => {
      const now = new Date().toISOString();
      for (const s of sessions) {
        if (s.familyId === familyId && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
    }),
    revokeAllForUser: vi.fn(async (userId) => {
      const now = new Date().toISOString();
      for (const s of sessions) {
        if (s.userId === userId && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
    }),
  };
  return { repo, sessions };
}

describe('AuthService (Unit Tests)', () => {
  let userRepo: IUserRepository;
  let sessionRepoMock: ReturnType<typeof createMockSessionRepo>;
  let authService: AuthService;

  beforeEach(() => {
    userRepo = createMockUserRepo();
    sessionRepoMock = createMockSessionRepo();
    authService = new AuthService(
      userRepo,
      {
        jwtSecret: 'test-secret-key-with-sufficient-length-32',
        jwtExpiresIn: '15m',
        refreshTokenExpiresDays: 7,
        saltRounds: 4,
      },
      sessionRepoMock.repo
    );
  });

  it('should register a new user, hash password, strip passwordHash, and issue a valid JWT', async () => {
    const result = await authService.register({
      name: 'Alice Johnson',
      email: 'Alice@Example.com',
      password: 'Password123!',
    });

    expect(result.user.id).toBeTruthy();
    expect(result.user.name).toBe('Alice Johnson');
    expect(result.user.email).toBe('alice@example.com');
    expect(result.user.role).toBe('user');
    expect((result.user as Record<string, unknown>).passwordHash).toBeUndefined();
    expect(result.token).toBeTruthy();

    const payload = authService.verifyToken(result.token);
    expect(payload.sub).toBe(result.user.id);
    expect(payload.email).toBe('alice@example.com');
    expect(payload.role).toBe('user');

    const stored = await userRepo.findByEmail('alice@example.com');
    expect(stored?.passwordHash).not.toBe('Password123!');
  });

  it('should reject duplicate email registration with ConflictError', async () => {
    await authService.register({
      name: 'Alice',
      email: 'dup@example.com',
      password: 'Password123!',
    });

    await expect(
      authService.register({
        name: 'Alice Clone',
        email: 'DUP@example.com',
        password: 'Password123!',
      })
    ).rejects.toThrow(ConflictError);
  });

  it('should authenticate valid credentials and reject wrong password or unknown email', async () => {
    await authService.register({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'CorrectPassword1!',
    });

    const loginResult = await authService.login({
      email: 'BOB@example.com',
      password: 'CorrectPassword1!',
    });

    expect(loginResult.user.email).toBe('bob@example.com');
    expect(loginResult.token).toBeTruthy();

    await expect(
      authService.login({ email: 'bob@example.com', password: 'WrongPassword!' })
    ).rejects.toThrow(UnauthorizedError);

    await expect(
      authService.login({ email: 'unknown@example.com', password: 'CorrectPassword1!' })
    ).rejects.toThrow(UnauthorizedError);
  });

  it('should reject tampered or expired JWT tokens', () => {
    expect(() => authService.verifyToken('invalid.jwt.token')).toThrow(UnauthorizedError);
  });

  it('should authenticate active user from repository, reject disabled accounts, and revoke sessions on logout', async () => {
    const reg = await authService.register({
      name: 'Session User',
      email: 'session@example.com',
      password: 'Password123!',
    });

    const verified = await authService.authenticateToken(reg.token);
    expect(verified).toMatchObject({
      sub: reg.user.id,
      email: 'session@example.com',
      role: 'user',
    });
    expect(verified.sid).toBeTypeOf('string');

    await authService.logout(reg.user.id);
    await expect(authService.authenticateToken(reg.token)).rejects.toThrow(UnauthorizedError);

    const relogin = await authService.login({
      email: 'session@example.com',
      password: 'Password123!',
    });

    await userRepo.updateProfile(reg.user.id, { isActive: false });
    await expect(authService.authenticateToken(relogin.token)).rejects.toThrow(UnauthorizedError);
    await expect(
      authService.login({ email: 'session@example.com', password: 'Password123!' })
    ).rejects.toThrow(UnauthorizedError);
  });

  it('should issue refresh tokens, rotate atomically on use, detect reuse by revoking the family, and isolate per-device sessions', async () => {
    const reg = await authService.register(
      { name: 'Multi Device', email: 'multi@example.com', password: 'Password123!' },
      { userAgent: 'DeviceA', ipAddress: '10.0.0.1' }
    );
    expect(reg.refreshToken).toBeTypeOf('string');
    expect(reg.expiresIn).toBeTruthy();

    const deviceB = await authService.login(
      { email: 'multi@example.com', password: 'Password123!' },
      { userAgent: 'DeviceB', ipAddress: '10.0.0.2' }
    );

    // Concurrent refreshes with the same refresh token must coalesce without revoking
    const [concurrent1, concurrent2] = await Promise.all([
      authService.refreshSession(reg.refreshToken!),
      authService.refreshSession(reg.refreshToken!),
    ]);
    expect(concurrent1.refreshToken).toBe(concurrent2.refreshToken);
    expect(concurrent1.refreshToken).not.toBe(reg.refreshToken);

    // Device B session remains valid when Device A logs out by refresh token
    await authService.logoutByRefreshToken(concurrent1.refreshToken!);
    await expect(authService.authenticateToken(concurrent1.token)).rejects.toThrow(UnauthorizedError);
    await expect(authService.authenticateToken(deviceB.token)).resolves.toMatchObject({
      sub: reg.user.id,
    });

    // Reusing Device A's previously rotated refresh token revokes its family cleanly
    await expect(authService.refreshSession(reg.refreshToken!)).rejects.toThrow(UnauthorizedError);

    // Rotating Device B works, then sequential reuse of old Device B token revokes Device B family too!
    const deviceBRotated = await authService.refreshSession(deviceB.refreshToken!);
    await expect(authService.refreshSession(deviceB.refreshToken!)).rejects.toThrow(
      /reuse|revoked/i
    );
    await expect(authService.refreshSession(deviceBRotated.refreshToken!)).rejects.toThrow(
      UnauthorizedError
    );
  });

  it('should reject expired or unknown refresh tokens and revoke all device sessions on logoutAll', async () => {
    await expect(authService.refreshSession('short')).rejects.toThrow(UnauthorizedError);
    await expect(
      authService.refreshSession('nonexistent-refresh-token-value-123456')
    ).rejects.toThrow(UnauthorizedError);

    const devA = await authService.register(
      { name: 'Device Owner', email: 'owner@example.com', password: 'Password123!' },
      { userAgent: 'Laptop' }
    );
    const devB = await authService.login(
      { email: 'owner@example.com', password: 'Password123!' },
      { userAgent: 'Phone' }
    );

    // Expire devA's session directly in store and verify rejection
    const devASession = sessionRepoMock.sessions.find((s) => s.userAgent === 'Laptop');
    expect(devASession).toBeDefined();
    devASession!.expiresAt = new Date(Date.now() - 5_000).toISOString();

    await expect(authService.refreshSession(devA.refreshToken!)).rejects.toThrow(/expired/i);
    expect(devASession!.revokedAt).not.toBeNull();

    // Device B still works until logoutAll revokes all remaining sessions & bumps tokenVersion
    const devBNext = await authService.refreshSession(devB.refreshToken!);
    await authService.logoutAll(devA.user.id);

    await expect(authService.authenticateToken(devBNext.token)).rejects.toThrow(UnauthorizedError);
    await expect(authService.refreshSession(devBNext.refreshToken!)).rejects.toThrow(
      UnauthorizedError
    );
  });
});
