import 'dotenv/config';
import { createApp } from './app';
import { loadConfig } from './config/env';
import { DatabaseManager } from './db/database';
import { runMigrations } from './db/migrations';
import { seedDatabase } from './db/seed';
import { formatErrorMessage } from './domain/errors';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const dbManager = new DatabaseManager(config.databaseUrl);

  await runMigrations(dbManager);

  if (process.env.AUTO_SEED !== 'false') {
    await seedDatabase(dbManager, { nodeEnv: config.nodeEnv });
  }

  const app = createApp({ dbManager, config });
  const server = app.listen(config.port, () => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'info',
        message: 'EventPass API listening',
        port: config.port,
        nodeEnv: config.nodeEnv,
      })
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'info',
        message: `Received ${signal}, shutting down gracefully`,
      })
    );

    const forceTimer = setTimeout(() => {
      console.error('Forced shutdown after graceful timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(async () => {
      try {
        await dbManager.close();
      } finally {
        clearTimeout(forceTimer);
        process.exit(0);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', formatErrorMessage(err));
  process.exit(1);
});
