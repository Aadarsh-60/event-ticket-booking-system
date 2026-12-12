import 'dotenv/config';
import { loadConfig } from '../config/env';
import { DatabaseManager } from '../db/database';
import { runMigrations } from '../db/migrations';
import { seedDatabase } from '../db/seed';

async function main(): Promise<void> {
  const config = loadConfig();
  const dbManager = new DatabaseManager(config.databasePath);

  try {
    runMigrations(dbManager.db);
    const result = await seedDatabase(dbManager);
    console.log('Database seed completed:', result);
  } finally {
    dbManager.close();
  }
}

main().catch((err) => {
  console.error('Failed to seed database:', err);
  process.exit(1);
});
