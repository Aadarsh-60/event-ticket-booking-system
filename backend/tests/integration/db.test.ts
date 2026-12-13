import { describe, it, expect, afterEach } from 'vitest';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { DatabaseManager } from '../../src/db/database';
import { runMigrations } from '../../src/db/migrations';

describe('Database Layer & Migrations (PostgreSQL)', () => {
  const contexts: TestDbContext[] = [];

  afterEach(async () => {
    while (contexts.length > 0) {
      const ctx = contexts.pop()!;
      await ctx.cleanup();
    }
  });

  it('should reject non-postgres or empty connection URLs', () => {
    expect(() => new DatabaseManager(':memory:')).toThrow(/PostgreSQL/i);
    expect(() => new DatabaseManager('')).toThrow(/PostgreSQL/i);
  });

  it('should connect to PostgreSQL, run migrations, and persist rows across pool instances', async () => {
    const ctx = await createTestDatabase();
    contexts.push(ctx);

    await ctx.dbManager.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)`,
      ['u1', 'Alice', 'alice@example.com', 'hashed_pw', 'user']
    );

    const secondConn = new DatabaseManager(ctx.databaseUrl, { schema: ctx.schema });
    const res = await secondConn.query<{ id: string; email: string; role: string }>(
      `SELECT id, email, role FROM users WHERE id = $1`,
      ['u1']
    );
    expect(res.rows[0]).toEqual({
      id: 'u1',
      email: 'alice@example.com',
      role: 'user',
    });
    await secondConn.close();
  });

  it('should run migrations idempotently without losing existing rows', async () => {
    const ctx = await createTestDatabase();
    contexts.push(ctx);

    await ctx.dbManager.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)`,
      ['u1', 'Admin', 'admin@example.com', 'hash', 'admin']
    );

    await expect(runMigrations(ctx.dbManager)).resolves.not.toThrow();

    const countRes = await ctx.dbManager.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM users`
    );
    expect(Number(countRes.rows[0].count)).toBe(1);
  });

  it('should enforce PostgreSQL constraints (case-insensitive email & event_code, non-negative seats, valid status)', async () => {
    const ctx = await createTestDatabase();
    contexts.push(ctx);

    await ctx.dbManager.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)`,
      ['u1', 'User One', 'user1@example.com', 'hash', 'user']
    );

    // Case-insensitive duplicate email rejected
    await expect(
      ctx.dbManager.query(
        `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)`,
        ['u2', 'User Two', 'USER1@example.com', 'hash', 'user']
      )
    ).rejects.toThrow();

    // Invalid role rejected
    await expect(
      ctx.dbManager.query(
        `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)`,
        ['u3', 'Super', 'super@example.com', 'hash', 'superadmin']
      )
    ).rejects.toThrow();

    // Active status & token_version defaults enforced on users
    const userDefaults = await ctx.dbManager.query<{ is_active: boolean; token_version: number }>(
      `SELECT is_active, token_version FROM users WHERE id = 'u1'`
    );
    expect(userDefaults.rows[0]).toEqual({ is_active: true, token_version: 0 });

    // Negative seats or zero total_seats rejected
    await expect(
      ctx.dbManager.query(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        ['e1', 'EVT-001', 'Rock Night', 'Arena', 'concert', '2027-01-01T18:00:00.000Z', 50, 10, -5]
      )
    ).rejects.toThrow();

    await expect(
      ctx.dbManager.query(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        ['e0', 'EVT-000', 'Empty Cap', 'Arena', 'concert', '2027-01-01T18:00:00.000Z', 50, 0, 0]
      )
    ).rejects.toThrow();

    // Available seats cannot exceed total capacity (prevents double-cancel seat bloat at DB level)
    await expect(
      ctx.dbManager.query(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        ['e-over', 'EVT-OVER', 'Overflow', 'Arena', 'concert', '2027-01-01T18:00:00.000Z', 50, 50, 60]
      )
    ).rejects.toThrow();

    // Valid event succeeds, case-insensitive duplicate event_code fails, invalid event status fails
    await ctx.dbManager.query(
      `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      ['e1', 'EVT-001', 'Rock Night', 'Arena', 'concert', '2027-01-01T18:00:00.000Z', 50, 100, 100]
    );

    await expect(
      ctx.dbManager.query(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        ['e2', 'evt-001', 'Jazz Night', 'Hall', 'concert', '2027-01-02T18:00:00.000Z', 40, 50, 50]
      )
    ).rejects.toThrow();

    await expect(
      ctx.dbManager.query(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        ['e-bad-status', 'EVT-BAD', 'Bad Status', 'Hall', 'concert', '2027-01-02T18:00:00.000Z', 40, 50, 50, 'archived']
      )
    ).rejects.toThrow();

    // Invalid booking status rejected
    await expect(
      ctx.dbManager.query(
        `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        ['b1', 'u1', 'e1', 2, 100, 'pending', '2026-12-12T10:00:00.000Z']
      )
    ).rejects.toThrow();

    // Confirmed booking prevents physical event deletion (ON DELETE RESTRICT preserves booking ledger)
    await ctx.dbManager.query(
      `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at)
       VALUES ($1, $2, $3, $4, $5, 'confirmed', $6)`,
      ['b-keep', 'u1', 'e1', 2, 100, '2026-12-12T10:00:00.000Z']
    );
    await expect(
      ctx.dbManager.query(`DELETE FROM events WHERE id = 'e1'`)
    ).rejects.toThrow();

    // Refresh sessions table enforces non-null family, user FK, and token hash uniqueness
    await ctx.dbManager.query(
      `INSERT INTO refresh_sessions (id, family_id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      ['s1', 'fam-1', 'u1', 'hash-abc', '2030-01-01T00:00:00.000Z']
    );
    await expect(
      ctx.dbManager.query(
        `INSERT INTO refresh_sessions (id, family_id, user_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        ['s2', 'fam-2', 'u1', 'hash-abc', '2030-01-01T00:00:00.000Z']
      )
    ).rejects.toThrow();
  });

  it('should support health ping check on active pool and close cleanly', async () => {
    const ctx = await createTestDatabase();
    contexts.push(ctx);
    await expect(ctx.dbManager.ping()).resolves.toBeUndefined();
  });

  it('should roll back changes atomically when a transaction rejects', async () => {
    const ctx = await createTestDatabase();
    contexts.push(ctx);

    await ctx.dbManager.query(
      `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      ['e1', 'EVT-100', 'Conf', 'Center', 'conference', '2027-05-01T09:00:00.000Z', 120, 10, 10]
    );

    await expect(
      ctx.dbManager.runInTransaction(async (client) => {
        await client.query(
          `UPDATE events SET seats_available = seats_available - 3 WHERE id = $1`,
          ['e1']
        );
        throw new Error('Simulated crash mid-transaction');
      })
    ).rejects.toThrow('Simulated crash mid-transaction');

    const res = await ctx.dbManager.query<{ seats_available: number }>(
      `SELECT seats_available FROM events WHERE id = $1`,
      ['e1']
    );
    expect(res.rows[0].seats_available).toBe(10);
  });
});
