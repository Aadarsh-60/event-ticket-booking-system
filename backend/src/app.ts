import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env';
import { AdminController } from './controllers/admin.controller';
import { AuthController } from './controllers/auth.controller';
import { BookingController } from './controllers/booking.controller';
import { EventController } from './controllers/event.controller';
import type { DatabaseManager } from './db/database';
import { NotFoundError } from './domain/errors';
import { createAuthMiddleware } from './middleware/auth.middleware';
import { errorHandler } from './middleware/error.middleware';
import { createRateLimiter } from './middleware/rate-limit.middleware';
import { PostgresAdminRepository } from './repositories/admin.repository';
import { PostgresBookingRepository } from './repositories/booking.repository';
import { PostgresEventRepository } from './repositories/event.repository';
import { PostgresUserRepository } from './repositories/user.repository';
import { createAdminRouter } from './routes/admin.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createBookingRouter, createEventBookingRouter } from './routes/booking.routes';
import { createEventRouter, listEventsQuerySchema } from './routes/event.routes';
import { validateQuery } from './middleware/validate.middleware';
import { AdminService } from './services/admin.service';
import { AuthService } from './services/auth.service';
import { BookingService } from './services/booking.service';
import { EventService } from './services/event.service';

export interface AppDependencies {
  dbManager: DatabaseManager;
  config: AppConfig;
}

export function createApp({ dbManager, config }: AppDependencies): Express {
  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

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
  const userRepository = new PostgresUserRepository(dbManager);
  const eventRepository = new PostgresEventRepository(dbManager);
  const bookingRepository = new PostgresBookingRepository(dbManager);
  const adminRepository = new PostgresAdminRepository(dbManager);

  // Services
  const authService = new AuthService(userRepository, {
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
    saltRounds: config.nodeEnv === 'test' ? 4 : 10,
  });
  const eventService = new EventService(eventRepository);
  const bookingService = new BookingService(bookingRepository);
  const adminService = new AdminService(adminRepository);

  // Middleware
  const authMiddleware = createAuthMiddleware(authService);

  // Controllers & Routes
  const authController = new AuthController(authService);
  const eventController = new EventController(eventService);
  const bookingController = new BookingController(bookingService);
  const adminController = new AdminController(adminService);

  // Public read-only upcoming events catalog for unauthenticated landing page browsing
  app.get('/api/public/events', validateQuery(listEventsQuerySchema), async (_req, res, next) => {
    try {
      const query = res.locals.validatedQuery as
        | { sortBy?: 'dateTime' | 'ticketPrice' | 'name' | 'seatsAvailable'; sortOrder?: 'asc' | 'desc'; page?: number; limit?: number }
        | undefined;
      const result = await eventService.getUpcomingEvents({
        includePast: false,
        includeCancelled: false,
        sortBy: query?.sortBy,
        sortOrder: query?.sortOrder,
        page: query?.page,
        limit: query?.limit,
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  const authRateLimiter = createRateLimiter({
    windowMs: config.authRateLimitWindowMs,
    maxRequests: config.authRateLimitMax,
    keyPrefix: 'auth',
    message: 'Too many authentication attempts. Please try again later.',
  });

  app.use('/api/auth', createAuthRouter(authController, authMiddleware, authRateLimiter));
  app.use('/api/events', createEventBookingRouter(bookingController, authMiddleware));
  app.use('/api/events', createEventRouter(eventController, authMiddleware));
  app.use('/api/bookings', createBookingRouter(bookingController, authMiddleware));
  app.use('/api/admin', createAdminRouter(adminController, authMiddleware));

  // Unmatched routes -> 404
  app.use((_req, _res, next) => {
    next(new NotFoundError('Endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
