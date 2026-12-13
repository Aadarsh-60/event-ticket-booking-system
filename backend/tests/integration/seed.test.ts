import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { seedDatabase } from '../../src/db/seed';
import { PostgresUserRepository } from '../../src/repositories/user.repository';
import { PostgresEventRepository } from '../../src/repositories/event.repository';

describe('Database Seeder (Integration)', () => {
  let dbCtx: TestDbContext;

  beforeEach(async () => {
    dbCtx = await createTestDatabase();
  });

  afterEach(async () => {
    await dbCtx.cleanup();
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

    const userRepo = new PostgresUserRepository(dbCtx.dbManager);
    const admin = await userRepo.findByEmail('admin@eventbooking.local');
    expect(admin).not.toBeNull();
    expect(admin?.role).toBe('admin');

    const eventRepo = new PostgresEventRepository(dbCtx.dbManager);
    const upcoming = await eventRepo.findUpcoming(new Date().toISOString());
    expect(upcoming.events.length).toBeGreaterThanOrEqual(4);

    const secondResult = await seedDatabase(dbCtx.dbManager, {
      adminName: 'System Admin',
      adminEmail: 'admin@eventbooking.local',
      adminPassword: 'Admin@123456',
      saltRounds: 4,
    });

    expect(secondResult.adminCreated).toBe(false);
    expect(secondResult.eventsCreated).toBe(0);
    const afterSecond = await eventRepo.findUpcoming(new Date().toISOString());
    expect(afterSecond.events).toHaveLength(upcoming.events.length);
  });

  it('should not seed hardcoded demo accounts in production and should require explicit admin password', async () => {
    await expect(
      seedDatabase(dbCtx.dbManager, {
        nodeEnv: 'production',
        saltRounds: 4,
      })
    ).rejects.toThrow(/ADMIN_PASSWORD/i);

    const prodResult = await seedDatabase(dbCtx.dbManager, {
      nodeEnv: 'production',
      adminName: 'Prod Admin',
      adminEmail: 'ops@eventpass.example',
      adminPassword: 'ProdStrongPassword99!',
      saltRounds: 4,
    });

    expect(prodResult.adminCreated).toBe(true);
    expect(prodResult.demoUserCreated).toBe(false);
    expect(prodResult.eventsCreated).toBe(0);

    const userRepo = new PostgresUserRepository(dbCtx.dbManager);
    expect(await userRepo.findByEmail('demo@eventbooking.local')).toBeNull();
    const opsAdmin = await userRepo.findByEmail('ops@eventpass.example');
    expect(opsAdmin?.role).toBe('admin');
  });
});
