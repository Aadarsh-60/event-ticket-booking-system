import { Router } from 'express';
import { z } from 'zod';
import type { BookingController } from '../controllers/booking.controller';
import type { createAuthMiddleware } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';

const bookTicketsSchema = z.object({
  tickets: z
    .number({ required_error: 'tickets is required', invalid_type_error: 'tickets must be a number' })
    .int('tickets must be a whole number')
    .min(1, 'tickets must be at least 1'),
});

const addSeatsSchema = z.object({
  seats: z
    .number({ required_error: 'seats is required', invalid_type_error: 'seats must be a number' })
    .int('seats must be a whole number')
    .min(1, 'seats must be at least 1'),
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

  router.post('/:id/book', validateBody(bookTicketsSchema), controller.book);
  router.post('/:id/add-seats', requireAdmin, validateBody(addSeatsSchema), controller.addSeats);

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

  router.get('/me', controller.listMine);
  router.post('/:id/cancel', controller.cancel);

  return router;
}
