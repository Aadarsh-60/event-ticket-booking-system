export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databasePath: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigin: string;
}

const DEFAULT_DEV_JWT_SECRET = 'dev-only-insecure-secret-change-in-production-32chars';

/**
 * Parses and validates runtime configuration from environment variables.
 * Rejects in-memory database paths and weak production secrets early at startup.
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

  const databasePath = (env.DATABASE_PATH ?? './data/event_booking.db').trim();
  if (!databasePath || databasePath === ':memory:' || databasePath.startsWith('file::memory:')) {
    throw new Error(
      'Invalid DATABASE_PATH: an in-memory SQLite database is not permitted. Provide a persistent file path.'
    );
  }

  const jwtSecret = (env.JWT_SECRET ?? (nodeEnv === 'production' ? '' : DEFAULT_DEV_JWT_SECRET)).trim();
  if (nodeEnv === 'production' && jwtSecret.length < 32) {
    throw new Error('Invalid JWT_SECRET: production requires a secret of at least 32 characters.');
  }
  if (!jwtSecret) {
    throw new Error('Invalid JWT_SECRET: secret must not be empty.');
  }

  const jwtExpiresIn = (env.JWT_EXPIRES_IN ?? '24h').trim();
  const corsOrigin = (env.CORS_ORIGIN ?? 'http://localhost:5173').trim();

  return {
    nodeEnv,
    port,
    databasePath,
    jwtSecret,
    jwtExpiresIn,
    corsOrigin,
  };
}
