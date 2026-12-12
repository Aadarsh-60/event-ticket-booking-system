import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseManager } from '../../src/db/database';
import { runMigrations } from '../../src/db/migrations';

describe('Database Layer & Migrations (Persistent SQLite)', () => {
  const tempDirs: string[] = [];

  function createTempDbPath(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'etbs-db-test-'));
    tempDirs.push(dir);
    return path.join(dir, 'nested', 'booking.db');
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('should reject :memory: database paths to enforce persistent storage', () => {
    expect(() => new DatabaseManager(':memory:')).toThrow(/in-memory/i);
  });

  it('should create parent directories, enable foreign keys, and persist data to disk', () => {
    const dbPath = createTempDbPath();
    const manager = new DatabaseManager(dbPath);
    runMigrations(manager.db);

    expect(fs.existsSync(dbPath)).toBe(true);

    const fkPragma = manager.db.pragma('foreign_keys', { simple: true });
    expect(fkPragma).toBe(1);

    // Insert a user and verify persistence across connection reopen
    manager.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`
      )
      .run('u1', 'Alice', 'alice@example.com', 'hashed_pw', 'user');
    manager.close();

    const reopened = new DatabaseManager(dbPath);
    const user = reopened.db.prepare(`SELECT * FROM users WHERE id = ?`).get('u1') as {
      id: string;
      email: string;
      role: string;
    };
    expect(user).toBeDefined();
    expect(user.email).toBe('alice@example.com');
    expect(user.role).toBe('user');
    reopened.close();
  });

  it('should run migrations idempotently without losing existing rows', () => {
    const dbPath = createTempDbPath();
    const manager = new DatabaseManager(dbPath);

    runMigrations(manager.db);
    manager.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`
      )
      .run('u1', 'Admin', 'admin@example.com', 'hash', 'admin');

    // Second migration run must not fail or clear rows
    expect(() => runMigrations(manager.db)).not.toThrow();
    const countRow = manager.db.prepare(`SELECT COUNT(*) as count FROM users`).get() as {
      count: number;
    };
    expect(countRow.count).toBe(1);
    manager.close();
  });

  it('should enforce table constraints (unique email, unique event_code, non-negative seats, valid booking status)', () => {
    const dbPath = createTempDbPath();
    const manager = new DatabaseManager(dbPath);
    runMigrations(manager.db);

    manager.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`
      )
      .run('u1', 'User One', 'user1@example.com', 'hash', 'user');

    // Duplicate email rejected
    expect(() =>
      manager.db
        .prepare(
          `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`
        )
        .run('u2', 'User Two', 'user1@example.com', 'hash', 'user')
    ).toThrow();

    // Invalid role rejected
    expect(() =>
      manager.db
        .prepare(
          `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`
        )
        .run('u3', 'Super', 'super@example.com', 'hash', 'superadmin')
    ).toThrow();

    // Negative seats rejected
    expect(() =>
      manager.db
        .prepare(
          `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, seats_available)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run('e1', 'EVT-001', 'Rock Night', 'Arena', 'concert', '2027-01-01T18:00:00.000Z', 50, -5)
    ).toThrow();

    // Valid event succeeds, duplicate event_code fails
    manager.db
      .prepare(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, seats_available)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('e1', 'EVT-001', 'Rock Night', 'Arena', 'concert', '2027-01-01T18:00:00.000Z', 50, 100);

    expect(() =>
      manager.db
        .prepare(
          `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, seats_available)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run('e2', 'EVT-001', 'Jazz Night', 'Hall', 'concert', '2027-01-02T18:00:00.000Z', 40, 50)
    ).toThrow();

    // Invalid booking status rejected
    expect(() =>
      manager.db
        .prepare(
          `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run('b1', 'u1', 'e1', 2, 100, 'pending', '2026-12-12T10:00:00.000Z')
    ).toThrow();

    manager.close();
  });

  it('should roll back changes atomically when a transaction throws', () => {
    const dbPath = createTempDbPath();
    const manager = new DatabaseManager(dbPath);
    runMigrations(manager.db);

    manager.db
      .prepare(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, seats_available)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('e1', 'EVT-100', 'Conf', 'Center', 'conference', '2027-05-01T09:00:00.000Z', 120, 10);

    expect(() =>
      manager.runInTransaction(() => {
        manager.db
          .prepare(`UPDATE events SET seats_available = seats_available - 3 WHERE id = ?`)
          .run('e1');
        throw new Error('Simulated crash mid-transaction');
      })
    ).toThrow('Simulated crash mid-transaction');

    const row = manager.db
      .prepare(`SELECT seats_available FROM events WHERE id = ?`)
      .get('e1') as { seats_available: number };
    expect(row.seats_available).toBe(10);

    manager.close();
  });
});

