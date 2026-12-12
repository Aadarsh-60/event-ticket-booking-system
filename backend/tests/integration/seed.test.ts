import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { seedDatabase } from '../../src/db/seed';
import { SqliteUserRepository } from '../../src/repositories/user.repository';
import { SqliteEventRepository } from '../../src/repositories/event.repository';

describe('Database Seeder (Integration)', () => {
  let dbCtx: TestDbContext;

  beforeEach(() => {
    dbCtx = createTestDatabase();
  });

  afterEach(() => {
    dbCtx.cleanup();
  });

  it('should seed default admin, demo user, and sample upcoming events idempotently', async () => {
    const firstResult = await seedDatabase(dbCtx.dbManager, {
      adminName: 'System Admin',
      adminEmail: 'admin@eventbooking.local',
      adminPassword: 'Admin@123456',
      saltRounds: 4,
    });

    expect(firstResult.adminCreated).toBe(true);
    expect(firstResult.eventsCreated).toBeGreaterThanOrEqual(4);

    const userRepo = new SqliteUserRepository(dbCtx.dbManager.db);
    const admin = userRepo.findByEmail('admin@eventbooking.local');
    expect(admin).not.toBeNull();
    expect(admin?.role).toBe('admin');

    const eventRepo = new SqliteEventRepository(dbCtx.dbManager.db);
    const upcoming = eventRepo.findUpcoming(new Date().toISOString());
    expect(upcoming.length).toBeGreaterThanOrEqual(4);

    // Running seed a second time must be a safe no-op
    const secondResult = await seedDatabase(dbCtx.dbManager, {
      adminName: 'System Admin',
      adminEmail: 'admin@eventbooking.local',
      adminPassword: 'Admin@123456',
      saltRounds: 4,
    });

    expect(secondResult.adminCreated).toBe(false);
    expect(secondResult.eventsCreated).toBe(0);
    expect(eventRepo.findUpcoming(new Date().toISOString())).toHaveLength(upcoming.length);
  });
});
