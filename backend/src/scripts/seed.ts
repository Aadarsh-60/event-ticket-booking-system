import 'dotenv/config';
import { loadConfig } from '../config/env';
import { DatabaseManager } from '../db/database';
import { runMigrations } from '../db/migrations';
import { seedDatabase } from '../db/seed';

async function main(): Promise<void> {
  const config = loadConfig();
  const dbManager = new DatabaseManager(config.databaseUrl);

  try {
    await runMigrations(dbManager);
    const result = await seedDatabase(dbManager);
    console.log('PostgreSQL database seed completed:', result);
  } finally {
    await dbManager.close();
  }
}

main().catch((err) => {
  console.error('Failed to seed database:', err);
  process.exit(1);
});
