import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { DatabaseManager } from './database';
import { PostgresEventRepository } from '../repositories/event.repository';
import { PostgresUserRepository } from '../repositories/user.repository';

export interface SeedOptions {
  nodeEnv?: 'development' | 'test' | 'production';
  adminName?: string;
  adminEmail?: string;
  adminPassword?: string;
  saltRounds?: number;
}

export interface SeedResult {
  adminCreated: boolean;
  demoUserCreated: boolean;
  eventsCreated: number;
}

const DEFAULT_DEV_ADMIN_PASSWORD = 'Admin@123456';

function futureDaysIso(daysFromNow: number, hourUtc = 19): string {
  const date = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date.toISOString();
}

/**
 * Idempotently seeds administrator, and in non-production environments seeds
 * a demo attendee account plus starter upcoming events when the DB is empty.
 */
export async function seedDatabase(
  dbManager: DatabaseManager,
  options: SeedOptions = {}
): Promise<SeedResult> {
  const userRepo = new PostgresUserRepository(dbManager);
  const eventRepo = new PostgresEventRepository(dbManager);

  const nodeEnv = options.nodeEnv ?? (process.env.NODE_ENV as SeedOptions['nodeEnv']) ?? 'development';
  const isProduction = nodeEnv === 'production';

  const saltRounds = options.saltRounds ?? 10;
  const adminEmail = (options.adminEmail ?? process.env.ADMIN_EMAIL ?? 'admin@eventbooking.local')
    .trim()
    .toLowerCase();
  const adminName = (options.adminName ?? process.env.ADMIN_NAME ?? 'System Admin').trim();
  const explicitAdminPassword = options.adminPassword ?? process.env.ADMIN_PASSWORD;

  if (
    isProduction &&
    (!explicitAdminPassword ||
      explicitAdminPassword.trim().length < 12 ||
      explicitAdminPassword === DEFAULT_DEV_ADMIN_PASSWORD)
  ) {
    throw new Error(
      'ADMIN_PASSWORD of at least 12 characters must be explicitly set when seeding in production.'
    );
  }

  const adminPassword = explicitAdminPassword ?? DEFAULT_DEV_ADMIN_PASSWORD;

  let adminCreated = false;
  if (!(await userRepo.findByEmail(adminEmail))) {
    const passwordHash = await bcrypt.hash(adminPassword, saltRounds);
    await userRepo.create({
      id: crypto.randomUUID(),
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: 'admin',
    });
    adminCreated = true;
  }

  // Never seed predictable demo accounts or sample starter catalog in production.
  if (isProduction) {
    return { adminCreated, demoUserCreated: false, eventsCreated: 0 };
  }

  let demoUserCreated = false;
  const demoEmail = 'demo@eventbooking.local';
  if (!(await userRepo.findByEmail(demoEmail))) {
    const demoHash = await bcrypt.hash('Demo@123456', saltRounds);
    await userRepo.create({
      id: crypto.randomUUID(),
      name: 'Demo Attendee',
      email: demoEmail,
      passwordHash: demoHash,
      role: 'user',
    });
    demoUserCreated = true;
  }

  let eventsCreated = 0;
  const countRes = await dbManager.query<{ count: string }>(
    'SELECT COUNT(*) as count FROM events'
  );
  const existingEventsCount = Number(countRes.rows[0].count);

  if (existingEventsCount === 0) {
    const sampleEvents = [
      {
        eventCode: 'CON-2027-SYMPH',
        name: 'Midnight Symphony Live',
        venue: 'Grand Philharmonic Hall',
        category: 'concert',
        dateTime: futureDaysIso(14, 19),
        ticketPrice: 89.0,
        totalSeats: 120,
        seatsAvailable: 120,
      },
      {
        eventCode: 'CONF-2027-ARCH',
        name: 'Global Systems Architecture Summit',
        venue: 'Metro Convention Center',
        category: 'conference',
        dateTime: futureDaysIso(25, 9),
        ticketPrice: 249.0,
        totalSeats: 200,
        seatsAvailable: 200,
      },
      {
        eventCode: 'SPT-2027-FINALS',
        name: 'Premier League Championship Finals',
        venue: 'National Arena',
        category: 'sports',
        dateTime: futureDaysIso(38, 17),
        ticketPrice: 135.5,
        totalSeats: 75,
        seatsAvailable: 75,
      },
      {
        eventCode: 'THT-2027-HAMLET',
        name: 'The Glass Horizon — Stage Premiere',
        venue: 'Royal Lyceum Theatre',
        category: 'theatre',
        dateTime: futureDaysIso(50, 18),
        ticketPrice: 65.0,
        totalSeats: 45,
        seatsAvailable: 45,
      },
      {
        eventCode: 'CON-2027-INDIE',
        name: 'Neon Echoes Indie Festival',
        venue: 'Waterfront Pavilion',
        category: 'concert',
        dateTime: futureDaysIso(64, 16),
        ticketPrice: 55.0,
        totalSeats: 12,
        seatsAvailable: 12,
      },
    ];

    for (const evt of sampleEvents) {
      await eventRepo.create({
        id: crypto.randomUUID(),
        ...evt,
      });
      eventsCreated += 1;
    }
  }

  return { adminCreated, demoUserCreated, eventsCreated };
}
