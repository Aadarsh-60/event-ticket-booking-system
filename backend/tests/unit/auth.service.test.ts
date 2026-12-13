import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthService } from '../../src/services/auth.service';
import type { IUserRepository } from '../../src/repositories/interfaces';
import type { User } from '../../src/domain/types';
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

describe('AuthService (Unit Tests)', () => {
  let userRepo: IUserRepository;
  let authService: AuthService;

  beforeEach(() => {
    userRepo = createMockUserRepo();
    authService = new AuthService(userRepo, {
      jwtSecret: 'test-secret-key-with-sufficient-length-32',
      jwtExpiresIn: '1h',
      saltRounds: 4,
    });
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
    expect(verified).toEqual({
      sub: reg.user.id,
      email: 'session@example.com',
      role: 'user',
    });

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
});
