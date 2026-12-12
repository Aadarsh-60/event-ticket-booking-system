import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env';
import { AuthController } from './controllers/auth.controller';
import type { DatabaseManager } from './db/database';
import { NotFoundError } from './domain/errors';
import { errorHandler } from './middleware/error.middleware';
import { SqliteUserRepository } from './repositories/user.repository';
import { createAuthRouter } from './routes/auth.routes';
import { AuthService } from './services/auth.service';

export interface AppDependencies {
  dbManager: DatabaseManager;
  config: AppConfig;
}

export function createApp({ dbManager, config }: AppDependencies): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Repositories
  const userRepository = new SqliteUserRepository(dbManager.db);

  // Services
  const authService = new AuthService(userRepository, {
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
    saltRounds: config.nodeEnv === 'test' ? 4 : 10,
  });

  // Controllers & Routes
  const authController = new AuthController(authService);
  app.use('/api/auth', createAuthRouter(authController));

  // Unmatched routes -> 404
  app.use((_req, _res, next) => {
    next(new NotFoundError('Endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
