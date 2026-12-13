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
import { createCsrfOriginMiddleware, noStoreHeaders } from './middleware/csrf.middleware';
import { errorHandler } from './middleware/error.middleware';
import { createRateLimiter } from './middleware/rate-limit.middleware';
import { createRequestContextMiddleware } from './middleware/request-context.middleware';
import { validateQuery } from './middleware/validate.middleware';
import { PostgresAdminRepository } from './repositories/admin.repository';
import { PostgresBookingRepository } from './repositories/booking.repository';
import { PostgresEventRepository } from './repositories/event.repository';
import { PostgresSessionRepository } from './repositories/session.repository';
import { PostgresUserRepository } from './repositories/user.repository';
import { createAdminRouter } from './routes/admin.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createBookingRouter, createEventBookingRouter } from './routes/booking.routes';
import { createEventRouter, listEventsQuerySchema } from './routes/event.routes';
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

  app.disable('x-powered-by');
  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(createRequestContextMiddleware(config.nodeEnv));
  app.use(helmet());

  const normalizeOrigin = (rawOrigin: string): string => {
    const trimmed = rawOrigin.trim();
    if (!trimmed) {
      return '';
    }
    try {
      return new URL(trimmed).origin;
    } catch {
      return trimmed.replace(/\/+$/, '');
    }
  };

  const allowedOrigins = config.corsOrigin
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(normalizeOrigin(origin))) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '100kb' }));

  // Database-verified readiness health probe
  app.get('/api/health', async (req, res) => {
    try {
      await dbManager.ping();
      res.status(200).json({ status: 'ok' });
    } catch {
      res.status(503).json({
        status: 'error',
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database connection unavailable',
          ...(req.requestId ? { requestId: req.requestId } : {}),
        },
      });
    }
  });

  // Repositories
  const userRepository = new PostgresUserRepository(dbManager);
  const sessionRepository = new PostgresSessionRepository(dbManager);
  const eventRepository = new PostgresEventRepository(dbManager);
  const bookingRepository = new PostgresBookingRepository(dbManager);
  const adminRepository = new PostgresAdminRepository(dbManager);

  // Services
  const authService = new AuthService(
    userRepository,
    {
      jwtSecret: config.jwtSecret,
      jwtExpiresIn: config.jwtExpiresIn,
      refreshTokenExpiresDays: config.refreshTokenExpiresDays,
      saltRounds: config.nodeEnv === 'test' ? 4 : 10,
    },
    sessionRepository
  );
  const eventService = new EventService(eventRepository);
  const bookingService = new BookingService(bookingRepository);
  const adminService = new AdminService(adminRepository);

  // Middleware
  const authMiddleware = createAuthMiddleware(authService);
  const csrfOriginMiddleware = createCsrfOriginMiddleware(allowedOrigins);
  const authRateLimiter = createRateLimiter({
    windowMs: config.authRateLimitWindowMs,
    maxRequests: config.authRateLimitMax,
    keyPrefix: 'auth',
    message: 'Too many authentication attempts. Please try again later.',
  });
  const refreshRateLimiter = createRateLimiter({
    windowMs: config.authRateLimitWindowMs,
    maxRequests: Math.max(config.authRateLimitMax * 5, 60),
    keyPrefix: 'auth-refresh',
    message: 'Too many session refresh requests. Please sign in again.',
  });

  // Controllers & Routes
  const authController = new AuthController(authService, {
    cookieSecure: config.cookieSecure,
    cookieSameSite: config.cookieSameSite,
    refreshTokenExpiresDays: config.refreshTokenExpiresDays,
  });
  const eventController = new EventController(eventService);
  const bookingController = new BookingController(bookingService);
  const adminController = new AdminController(adminService);

  // Public read-only upcoming events catalog for unauthenticated landing page browsing
  app.get('/api/public/events', validateQuery(listEventsQuerySchema), async (_req, res, next) => {
    try {
      const query = res.locals.validatedQuery as
        | {
            sortBy?: 'dateTime' | 'ticketPrice' | 'name' | 'seatsAvailable';
            sortOrder?: 'asc' | 'desc';
            page?: number;
            limit?: number;
          }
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

  app.use(
    '/api/auth',
    createAuthRouter(
      authController,
      authMiddleware,
      authRateLimiter,
      refreshRateLimiter,
      csrfOriginMiddleware
    )
  );
  app.use('/api/events', noStoreHeaders, createEventBookingRouter(bookingController, authMiddleware));
  app.use('/api/events', noStoreHeaders, createEventRouter(eventController, authMiddleware));
  app.use('/api/bookings', noStoreHeaders, createBookingRouter(bookingController, authMiddleware));
  app.use('/api/admin', noStoreHeaders, createAdminRouter(adminController, authMiddleware));

  // Unmatched routes -> 404
  app.use((_req, _res, next) => {
    next(new NotFoundError('Endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
