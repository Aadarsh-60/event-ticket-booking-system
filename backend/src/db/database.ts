import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

/**
 * Manages a persistent SQLite database connection and serialized write transactions.
 */
export class DatabaseManager {
  public readonly db: Database.Database;

  constructor(databasePath: string) {
    const trimmed = databasePath.trim();
    if (!trimmed || trimmed === ':memory:' || trimmed.startsWith('file::memory:')) {
      throw new Error(
        'In-memory database is not allowed. Please specify a persistent file path.'
      );
    }

    const resolvedPath = path.resolve(trimmed);
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

    this.db = new Database(resolvedPath);
    // WAL mode and busy_timeout protect concurrent reads/writes; foreign_keys enforces relational integrity.
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
  }

  /**
   * Executes a synchronous unit of work inside a BEGIN IMMEDIATE transaction
   * so concurrent writers serialize cleanly without lost updates.
   */
  public runInTransaction<T>(work: () => T): T {
    const tx = this.db.transaction(work);
    return tx.immediate();
  }

  public close(): void {
    this.db.close();
  }
}
