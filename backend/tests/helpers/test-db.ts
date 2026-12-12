import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseManager } from '../../src/db/database';
import { runMigrations } from '../../src/db/migrations';

export interface TestDbContext {
  dbManager: DatabaseManager;
  dbPath: string;
  cleanup: () => void;
}

/**
 * Provisions an isolated temporary file-based SQLite database for a test suite.
 */
export function createTestDatabase(): TestDbContext {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'etbs-test-'));
  const dbPath = path.join(dir, 'test.db');
  const dbManager = new DatabaseManager(dbPath);
  runMigrations(dbManager.db);

  return {
    dbManager,
    dbPath,
    cleanup: () => {
      try {
        dbManager.close();
      } catch {
        // Ignore if already closed by test
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
