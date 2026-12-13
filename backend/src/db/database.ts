import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

export interface DatabaseManagerOptions {
  schema?: string;
  maxConnections?: number;
  statementTimeoutMs?: number;
}

const SAFE_SCHEMA_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/**
 * Resolves TLS configuration for cloud PostgreSQL URLs while preserving plain TCP for
 * local Docker containers and dotless internal service hostnames (e.g. Render private Postgres).
 */
export function resolvePoolSslConfig(
  connectionString: string
): { rejectUnauthorized: boolean } | undefined {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    return undefined;
  }

  const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
  if (sslMode === 'disable') {
    return undefined;
  }
  if (sslMode === 'require' || sslMode === 'no-verify') {
    return { rejectUnauthorized: false };
  }
  if (sslMode === 'verify-ca' || sslMode === 'verify-full') {
    return { rejectUnauthorized: true };
  }

  const host = parsed.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocal && host.includes('.')) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

/**
 * Manages a PostgreSQL connection pool and ACID transactional execution.
 */
export class DatabaseManager {
  public readonly pool: Pool;

  constructor(databaseUrl: string, options: DatabaseManagerOptions = {}) {
    const trimmed = databaseUrl.trim();
    if (!trimmed || (!trimmed.startsWith('postgres://') && !trimmed.startsWith('postgresql://'))) {
      throw new Error(
        'Invalid database URL. Please provide a PostgreSQL connection string (postgresql://...).'
      );
    }

    if (options.schema && !SAFE_SCHEMA_NAME.test(options.schema)) {
      throw new Error(`Invalid PostgreSQL schema name: "${options.schema}"`);
    }

    const ssl = resolvePoolSslConfig(trimmed);

    this.pool = new Pool({
      connectionString: trimmed,
      max: options.maxConnections ?? 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      statement_timeout: options.statementTimeoutMs ?? 15_000,
      ...(ssl ? { ssl } : {}),
      ...(options.schema ? { options: `-c search_path=${options.schema},public` } : {}),
    });

    // Prevent unhandled pool-level idle client errors from crashing the Node process.
    this.pool.on('error', (err) => {
      if (process.env.NODE_ENV !== 'test') {
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'error',
            message: 'Unexpected PostgreSQL pool error',
            error: err.message,
          })
        );
      }
    });
  }

  public query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  public async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  /**
   * Executes an asynchronous unit of work inside a PostgreSQL transaction.
   * Preserves the primary error if rollback fails and destroys broken clients.
   */
  public async runInTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let destroyClient = false;
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        destroyClient = true;
      }
      throw error;
    } finally {
      client.release(destroyClient);
    }
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
