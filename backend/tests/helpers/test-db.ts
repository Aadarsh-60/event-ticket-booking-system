import crypto from 'node:crypto';
import { Pool } from 'pg';
import { DatabaseManager } from '../../src/db/database';
import { runMigrations } from '../../src/db/migrations';

export interface TestDbContext {
  dbManager: DatabaseManager;
  databaseUrl: string;
  schema: string;
  cleanup: () => Promise<void>;
}

const DEFAULT_TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:5433/event_booking';

/**
 * Provisions an isolated PostgreSQL schema for a test suite so parallel Vitest
 * workers run against a real PostgreSQL instance without interfering with one another.
 */
export async function createTestDatabase(): Promise<TestDbContext> {
  const schema = `test_${crypto.randomUUID().replace(/-/g, '')}`;
  const adminPool = new Pool({ connectionString: DEFAULT_TEST_DB_URL });

  await adminPool.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  await adminPool.end();

  const dbManager = new DatabaseManager(DEFAULT_TEST_DB_URL, { schema });
  await runMigrations(dbManager);

  return {
    dbManager,
    databaseUrl: DEFAULT_TEST_DB_URL,
    schema,
    cleanup: async () => {
      try {
        await dbManager.close();
      } catch {
        // Ignore if already closed
      }
      const dropPool = new Pool({ connectionString: DEFAULT_TEST_DB_URL });
      try {
        await dropPool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      } finally {
        await dropPool.end();
      }
    },
  };
}
