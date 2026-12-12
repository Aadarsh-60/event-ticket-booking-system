import 'dotenv/config';
import { createApp } from './app';
import { loadConfig } from './config/env';
import { DatabaseManager } from './db/database';
import { runMigrations } from './db/migrations';
import { seedDatabase } from './db/seed';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const dbManager = new DatabaseManager(config.databaseUrl);

  await runMigrations(dbManager);

  if (process.env.AUTO_SEED !== 'false') {
    await seedDatabase(dbManager);
  }

  const app = createApp({ dbManager, config });
  const server = app.listen(config.port, () => {
    console.log(`Event Ticket Booking API listening on http://localhost:${config.port}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await dbManager.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
