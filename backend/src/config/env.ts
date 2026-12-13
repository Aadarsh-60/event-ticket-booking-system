export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigin: string;
  trustProxy: boolean;
  authRateLimitWindowMs: number;
  authRateLimitMax: number;
}

const DEFAULT_DEV_JWT_SECRET = 'dev-only-insecure-secret-change-in-production-32chars';
const DEFAULT_DEV_DATABASE_URL = 'postgresql://postgres:postgres@localhost:5433/event_booking';

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Invalid ${name} value: "${raw}". Expected a positive integer.`);
  }
  return value;
}

/**
 * Parses and validates runtime configuration from environment variables.
 * Enforces a PostgreSQL connection URL, strong production JWT secrets,
 * and rate limiting settings.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawEnv = env.NODE_ENV ?? 'development';
  const nodeEnv =
    rawEnv === 'production' || rawEnv === 'test' || rawEnv === 'development'
      ? rawEnv
      : 'development';

  const rawPort = env.PORT ?? '4000';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: "${rawPort}". Expected an integer between 1 and 65535.`);
  }

  const databaseUrl = (
    env.DATABASE_URL ?? (nodeEnv === 'production' ? '' : DEFAULT_DEV_DATABASE_URL)
  ).trim();

  if (
    !databaseUrl ||
    (!databaseUrl.startsWith('postgres://') && !databaseUrl.startsWith('postgresql://'))
  ) {
    throw new Error(
      'Invalid DATABASE_URL: expected a valid PostgreSQL connection string (postgresql://... or postgres://...).'
    );
  }

  const jwtSecret = (
    env.JWT_SECRET ?? (nodeEnv === 'production' ? '' : DEFAULT_DEV_JWT_SECRET)
  ).trim();
  if (
    nodeEnv === 'production' &&
    (jwtSecret.length < 32 || jwtSecret === DEFAULT_DEV_JWT_SECRET)
  ) {
    throw new Error(
      'Invalid JWT_SECRET: production requires a unique secret of at least 32 characters.'
    );
  }
  if (!jwtSecret) {
    throw new Error('Invalid JWT_SECRET: secret must not be empty.');
  }

  const jwtExpiresIn = (env.JWT_EXPIRES_IN ?? '24h').trim();
  if (!jwtExpiresIn) {
    throw new Error('Invalid JWT_EXPIRES_IN: expiration duration must not be empty.');
  }

  const corsOrigin = (env.CORS_ORIGIN ?? 'http://localhost:5173').trim();
  if (!corsOrigin) {
    throw new Error('Invalid CORS_ORIGIN: allowed origin must not be empty.');
  }

  const trustProxy = env.TRUST_PROXY === 'true';
  const authRateLimitWindowMs = parsePositiveInt(
    env.AUTH_RATE_LIMIT_WINDOW_MS,
    15 * 60 * 1000,
    'AUTH_RATE_LIMIT_WINDOW_MS'
  );
  const authRateLimitMax = parsePositiveInt(
    env.AUTH_RATE_LIMIT_MAX,
    nodeEnv === 'test' ? 200 : 20,
    'AUTH_RATE_LIMIT_MAX'
  );

  return {
    nodeEnv,
    port,
    databaseUrl,
    jwtSecret,
    jwtExpiresIn,
    corsOrigin,
    trustProxy,
    authRateLimitWindowMs,
    authRateLimitMax,
  };
}
