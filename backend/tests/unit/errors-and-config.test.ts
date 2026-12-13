import { describe, it, expect } from 'vitest';
import {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  TooManyRequestsError,
} from '../../src/domain/errors';
import { loadConfig } from '../../src/config/env';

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
