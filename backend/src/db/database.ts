import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

export interface DatabaseManagerOptions {
  schema?: string;
  maxConnections?: number;
}

const SAFE_SCHEMA_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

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

    this.pool = new Pool({
      connectionString: trimmed,
      max: options.maxConnections ?? 10,
      ...(options.schema ? { options: `-c search_path=${options.schema},public` } : {}),
    });
  }

  public query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  /**
   * Executes an asynchronous unit of work inside a PostgreSQL transaction.
   * Automatically commits on success and rolls back on any error.
   */
  public async runInTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
