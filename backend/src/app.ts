import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env';
import { AuthController } from './controllers/auth.controller';
import { EventController } from './controllers/event.controller';
import type { DatabaseManager } from './db/database';
import { NotFoundError } from './domain/errors';
import { createAuthMiddleware } from './middleware/auth.middleware';
import { errorHandler } from './middleware/error.middleware';
import { SqliteEventRepository } from './repositories/event.repository';
import { SqliteUserRepository } from './repositories/user.repository';
import { createAuthRouter } from './routes/auth.routes';
import { createEventRouter } from './routes/event.routes';
import { AuthService } from './services/auth.service';
import { EventService } from './services/event.service';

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
  const eventRepository = new SqliteEventRepository(dbManager.db);

  // Services
  const authService = new AuthService(userRepository, {
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
    saltRounds: config.nodeEnv === 'test' ? 4 : 10,
  });
  const eventService = new EventService(eventRepository);

  // Middleware
  const authMiddleware = createAuthMiddleware(authService);

  // Controllers & Routes
  const authController = new AuthController(authService);
  const eventController = new EventController(eventService);

  app.use('/api/auth', createAuthRouter(authController));
  app.use('/api/events', createEventRouter(eventController, authMiddleware));

  // Unmatched routes -> 404
  app.use((_req, _res, next) => {
    next(new NotFoundError('Endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
