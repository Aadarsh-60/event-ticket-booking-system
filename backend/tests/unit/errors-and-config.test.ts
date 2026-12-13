import { describe, it, expect } from 'vitest';
import {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  TooManyRequestsError,
  formatErrorMessage,
} from '../../src/domain/errors';
import { loadConfig } from '../../src/config/env';
import { resolvePoolSslConfig } from '../../src/db/database';
import {
  buildClearRefreshCookieHeader,
  buildRefreshCookieHeader,
  parseCookieHeader,
} from '../../src/utils/cookies';

describe('Domain Error Hierarchy', () => {
  it('should create specialized HTTP errors with accurate status codes and error codes', () => {
    const validation = new ValidationError('Invalid ticket count', { field: 'tickets' });
    const unauthorized = new UnauthorizedError();
    const forbidden = new ForbiddenError('Admin privileges required');
    const notFound = new NotFoundError('Event not found');
    const conflict = new ConflictError('Event code already exists');
    const rateLimited = new TooManyRequestsError('Too many attempts', 60);

    expect(validation).toBeInstanceOf(AppError);
    expect(validation).toBeInstanceOf(Error);
    expect(validation.statusCode).toBe(400);
    expect(validation.code).toBe('VALIDATION_ERROR');
    expect(validation.details).toEqual({ field: 'tickets' });

    expect(unauthorized.statusCode).toBe(401);
    expect(unauthorized.code).toBe('UNAUTHORIZED');

    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.code).toBe('FORBIDDEN');

    expect(notFound.statusCode).toBe(404);
    expect(notFound.code).toBe('NOT_FOUND');

    expect(conflict.statusCode).toBe(409);
    expect(conflict.code).toBe('CONFLICT');

    expect(rateLimited.statusCode).toBe(429);
    expect(rateLimited.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(rateLimited.retryAfterSeconds).toBe(60);
  });
});

describe('Environment Configuration Loader (PostgreSQL)', () => {
  it('should load valid configuration with PostgreSQL DATABASE_URL', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '4500',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
      JWT_SECRET: 'super-secret-test-key-at-least-32-chars',
      JWT_EXPIRES_IN: '12h',
      CORS_ORIGIN: 'http://localhost:5173',
    });

    expect(config.port).toBe(4500);
    expect(config.nodeEnv).toBe('test');
    expect(config.databaseUrl).toBe('postgresql://postgres:postgres@localhost:5433/event_booking');
    expect(config.jwtSecret).toBe('super-secret-test-key-at-least-32-chars');
    expect(config.jwtExpiresIn).toBe('12h');
    expect(config.refreshTokenExpiresDays).toBe(7);
    expect(config.cookieSecure).toBe(false);
    expect(config.corsOrigin).toBe('http://localhost:5173');
  });

  it('should default access token lifetime to 15m and secure cookies in production', () => {
    const prodConfig = loadConfig({
      NODE_ENV: 'production',
      PORT: '4000',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
      JWT_SECRET: 'super-secret-prod-key-at-least-32-chars-unique',
    });

    expect(prodConfig.jwtExpiresIn).toBe('15m');
    expect(prodConfig.refreshTokenExpiresDays).toBe(7);
    expect(prodConfig.cookieSecure).toBe(true);

    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        PORT: '4000',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
        JWT_SECRET: 'super-secret-test-key-at-least-32-chars',
        REFRESH_TOKEN_EXPIRES_DAYS: '91',
      })
    ).toThrow(/REFRESH_TOKEN_EXPIRES_DAYS/i);
  });

  it('should reject invalid port numbers', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        PORT: 'not-a-port',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
        JWT_SECRET: 'super-secret-test-key-at-least-32-chars',
      })
    ).toThrow(/PORT/i);
  });

  it('should reject missing, weak, or default dev JWT_SECRET in production', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        PORT: '4000',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
        JWT_SECRET: 'short',
      })
    ).toThrow(/JWT_SECRET/i);

    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        PORT: '4000',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
        JWT_SECRET: 'dev-only-insecure-secret-change-in-production-32chars',
      })
    ).toThrow(/JWT_SECRET/i);
  });

  it('should reject invalid or in-memory database configuration', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        PORT: '4000',
        DATABASE_URL: ':memory:',
        JWT_SECRET: 'super-secret-test-key-at-least-32-chars',
      })
    ).toThrow(/DATABASE_URL/i);

    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        PORT: '4000',
        DATABASE_URL: 'sqlite://./local.db',
        JWT_SECRET: 'super-secret-test-key-at-least-32-chars',
      })
    ).toThrow(/DATABASE_URL/i);
  });
});

describe('Refresh Cookie Serialization & Parsing', () => {
  it('should serialize HttpOnly SameSite=Lax cookies and parse encoded cookie headers safely', () => {
    const devCookie = buildRefreshCookieHeader('tok+1/2=3', {
      maxAgeSeconds: 604800,
      secure: false,
    });
    expect(devCookie).toContain('ep_refresh_token=tok%2B1%2F2%3D3');
    expect(devCookie).toContain('HttpOnly');
    expect(devCookie).toContain('SameSite=Lax');
    expect(devCookie).toContain('Path=/api/auth');
    expect(devCookie).not.toContain('Secure');

    const prodCookie = buildRefreshCookieHeader('abc123', {
      maxAgeSeconds: 3600,
      secure: true,
    });
    expect(prodCookie).toContain('Secure');

    const crossSiteCookie = buildRefreshCookieHeader('cross123', {
      maxAgeSeconds: 3600,
      secure: false,
      sameSite: 'none',
    });
    expect(crossSiteCookie).toContain('SameSite=None');
    expect(crossSiteCookie).toContain('Secure');

    const cleared = buildClearRefreshCookieHeader(true, 'none');
    expect(cleared).toContain('ep_refresh_token=;');
    expect(cleared).toContain('Max-Age=0');
    expect(cleared).toContain('SameSite=None');
    expect(cleared).toContain('Secure');

    const cfgNone = loadConfig({
      NODE_ENV: 'development',
      PORT: '4000',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
      JWT_SECRET: 'super-secret-test-key-at-least-32-chars',
      COOKIE_SAME_SITE: 'none',
    });
    expect(cfgNone.cookieSameSite).toBe('none');
    expect(cfgNone.cookieSecure).toBe(true);

    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        PORT: '4000',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/event_booking',
        JWT_SECRET: 'super-secret-test-key-at-least-32-chars',
        COOKIE_SAME_SITE: 'invalid-mode',
      })
    ).toThrow(/COOKIE_SAME_SITE/i);

    const parsed = parseCookieHeader('foo=bar; ep_refresh_token=tok%2B1%2F2%3D3; bad=%E0%A4%A');
    expect(parsed.foo).toBe('bar');
    expect(parsed.ep_refresh_token).toBe('tok+1/2=3');
    expect(parsed.bad).toBe('%E0%A4%A');
  });
});

describe('Cloud PostgreSQL SSL & Startup Error Formatting', () => {
  it('enables TLS for external cloud PostgreSQL FQDNs while keeping local and Render internal TCP unencrypted', () => {
    expect(
      resolvePoolSslConfig('postgresql://postgres:postgres@localhost:5433/event_booking')
    ).toBeUndefined();
    expect(
      resolvePoolSslConfig('postgresql://user:pass@dpg-abc123-a/event_booking')
    ).toBeUndefined();
    expect(
      resolvePoolSslConfig(
        'postgresql://user:pass@dpg-abc123-a.oregon-postgres.render.com/event_booking'
      )
    ).toEqual({ rejectUnauthorized: false });
    expect(
      resolvePoolSslConfig(
        'postgresql://user:pass@ep-cool-123.us-east-2.aws.neon.tech/neondb?sslmode=require'
      )
    ).toEqual({ rejectUnauthorized: false });
    expect(
      resolvePoolSslConfig(
        'postgresql://user:pass@db.example.com/db?sslmode=verify-full'
      )
    ).toEqual({ rejectUnauthorized: true });
    expect(
      resolvePoolSslConfig('postgresql://user:pass@db.example.com/db?sslmode=disable')
    ).toBeUndefined();
  });

  it('extracts detailed nested sub-errors from AggregateError when message is empty', () => {
    const inner1 = Object.assign(new Error('connect ECONNREFUSED ::1:5433'), {
      code: 'ECONNREFUSED',
    });
    const inner2 = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5433'), {
      code: 'ECONNREFUSED',
    });
    const agg = Object.assign(new AggregateError([inner1, inner2], ''), { code: 'ECONNREFUSED' });

    const formatted = formatErrorMessage(agg);
    expect(formatted).toContain('ECONNREFUSED');
    expect(formatted).toContain('127.0.0.1:5433');
    expect(formatErrorMessage(new Error('Invalid DATABASE_URL'))).toBe('Invalid DATABASE_URL');
  });
});
