import { Router } from 'express';
import { z } from 'zod';
import type { BookingController } from '../controllers/booking.controller';
import type { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  paginationQuerySchema,
  resourceIdParamsSchema,
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware';
import { MAX_SEATS_PER_ADD, MAX_TICKETS_PER_BOOKING } from '../services/booking.service';

const bookTicketsSchema = z.object({
  tickets: z
    .number({ required_error: 'tickets is required', invalid_type_error: 'tickets must be a number' })
    .int('tickets must be a whole number')
    .min(1, 'tickets must be at least 1')
    .max(MAX_TICKETS_PER_BOOKING, `Cannot book more than ${MAX_TICKETS_PER_BOOKING} tickets in one booking`),
});

const addSeatsSchema = z.object({
  seats: z
    .number({ required_error: 'seats is required', invalid_type_error: 'seats must be a number' })
    .int('seats must be a whole number')
    .min(1, 'seats must be at least 1')
    .max(MAX_SEATS_PER_ADD, `Cannot add more than ${MAX_SEATS_PER_ADD} seats at once`),
});

/**
 * Event-scoped booking and seat-inventory endpoints mounted under /api/events.
 */
export function createEventBookingRouter(
  controller: BookingController,
  authMiddleware: ReturnType<typeof createAuthMiddleware>
): Router {
  const router = Router();
  const { requireAuth, requireAdmin } = authMiddleware;

  router.use(requireAuth);

  router.post(
    '/:id/book',
    validateParams(resourceIdParamsSchema),
    validateBody(bookTicketsSchema),
    controller.book
  );
  router.post(
    '/:id/add-seats',
    requireAdmin,
    validateParams(resourceIdParamsSchema),
    validateBody(addSeatsSchema),
    controller.addSeats
  );

  return router;
}

/**
 * User booking endpoints mounted under /api/bookings.
 */
export function createBookingRouter(
  controller: BookingController,
  authMiddleware: ReturnType<typeof createAuthMiddleware>
): Router {
  const router = Router();
  const { requireAuth } = authMiddleware;

  router.use(requireAuth);

  router.get('/me', validateQuery(paginationQuerySchema), controller.listMine);
  router.post('/:id/cancel', validateParams(resourceIdParamsSchema), controller.cancel);

  return router;
}
