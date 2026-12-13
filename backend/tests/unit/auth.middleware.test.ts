import { describe, it, expect, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { createAuthMiddleware } from '../../src/middleware/auth.middleware';
import { ForbiddenError, UnauthorizedError } from '../../src/domain/errors';
import type { AuthService } from '../../src/services/auth.service';

describe('Auth Middleware (Unit Tests)', () => {
  const mockAuthService = {
    authenticateToken: vi.fn(async (token: string) => {
      if (token === 'valid-user-token') {
        return { sub: 'u1', email: 'user@example.com', role: 'user' as const };
      }
      if (token === 'valid-admin-token') {
        return { sub: 'a1', email: 'admin@example.com', role: 'admin' as const };
      }
      throw new UnauthorizedError('Invalid or expired authentication token');
    }),
  } as unknown as AuthService;

  const { requireAuth, requireAdmin } = createAuthMiddleware(mockAuthService);

  function createMockReq(headers: Record<string, string> = {}): Request {
    return { headers } as unknown as Request;
  }

  it('should reject missing or malformed Authorization header with UnauthorizedError', async () => {
    const next = vi.fn() as unknown as NextFunction;
    await requireAuth(createMockReq(), {} as Response, next);
    expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));

    const next2 = vi.fn() as unknown as NextFunction;
    await requireAuth(createMockReq({ authorization: 'Basic abc' }), {} as Response, next2);
    expect(next2).toHaveBeenCalledWith(expect.any(UnauthorizedError));

    const next3 = vi.fn() as unknown as NextFunction;
    await requireAuth(createMockReq({ authorization: 'Bearer ' }), {} as Response, next3);
    expect(next3).toHaveBeenCalledWith(expect.any(UnauthorizedError));
  });

  it('should attach authoritative DB user payload to req.user for valid Bearer token', async () => {
    const req = createMockReq({ authorization: 'Bearer valid-user-token' });
    const next = vi.fn() as unknown as NextFunction;

    await requireAuth(req, {} as Response, next);
    expect(req.user).toEqual({ sub: 'u1', email: 'user@example.com', role: 'user' });
    expect(next).toHaveBeenCalledWith();
  });

  it('should reject invalid or revoked Bearer token via authenticateToken', async () => {
    const req = createMockReq({ authorization: 'Bearer revoked-token' });
    const next = vi.fn() as unknown as NextFunction;

    await requireAuth(req, {} as Response, next);
    expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
  });

  it('should reject non-admin user on requireAdmin with ForbiddenError', () => {
    const req = { user: { sub: 'u1', email: 'user@example.com', role: 'user' } } as Request;
    const next = vi.fn() as unknown as NextFunction;

    requireAdmin(req, {} as Response, next);
    expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
  });

  it('should allow admin user on requireAdmin', () => {
    const req = { user: { sub: 'a1', email: 'admin@example.com', role: 'admin' } } as Request;
    const next = vi.fn() as unknown as NextFunction;

    requireAdmin(req, {} as Response, next);
    expect(next).toHaveBeenCalledWith();
  });
});
