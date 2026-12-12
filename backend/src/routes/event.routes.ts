import { Router } from 'express';
import { z } from 'zod';
import type { EventController } from '../controllers/event.controller';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import type { createAuthMiddleware } from '../middleware/auth.middleware';

const isoDateTimeString = z
  .string({ required_error: 'dateTime is required' })
  .trim()
  .refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: 'Invalid ISO date/time string',
  });

const createEventSchema = z.object({
  eventCode: z
    .string({ required_error: 'eventCode is required' })
    .trim()
    .min(2, 'eventCode must be at least 2 characters')
    .max(50, 'eventCode must not exceed 50 characters'),
  name: z
    .string({ required_error: 'name is required' })
    .trim()
    .min(2, 'name must be at least 2 characters')
    .max(150, 'name must not exceed 150 characters'),
  venue: z
    .string({ required_error: 'venue is required' })
    .trim()
    .min(2, 'venue must be at least 2 characters')
    .max(150, 'venue must not exceed 150 characters'),
  category: z
    .string({ required_error: 'category is required' })
    .trim()
    .min(2, 'category must be at least 2 characters')
    .max(50, 'category must not exceed 50 characters'),
  dateTime: isoDateTimeString,
  ticketPrice: z
    .number({ required_error: 'ticketPrice is required' })
    .finite('ticketPrice must be a finite number')
    .min(0, 'ticketPrice cannot be negative'),
  seatsAvailable: z
    .number({ required_error: 'seatsAvailable is required' })
    .int('seatsAvailable must be a whole number')
    .min(0, 'seatsAvailable cannot be negative'),
});

const updateEventSchema = createEventSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided to update an event',
  });

const optionalDateQuery = z
  .string()
  .trim()
  .optional()
  .refine((val) => val === undefined || val === '' || !Number.isNaN(new Date(val).getTime()), {
    message: 'Invalid date query parameter',
  })
  .transform((val) => (val === '' ? undefined : val));

const optionalNumberQuery = z.preprocess(
  (val) => (val === '' || val === undefined ? undefined : Number(val)),
  z.number().finite().min(0, 'Price cannot be negative').optional()
);

const searchEventsQuerySchema = z.object({
  name: z.string().trim().optional(),
  venue: z.string().trim().optional(),
  category: z.string().trim().optional(),
  startDate: optionalDateQuery,
  endDate: optionalDateQuery,
  minPrice: optionalNumberQuery,
  maxPrice: optionalNumberQuery,
  includePast: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
});

export function createEventRouter(
  controller: EventController,
  authMiddleware: ReturnType<typeof createAuthMiddleware>
): Router {
  const router = Router();
  const { requireAuth, requireAdmin } = authMiddleware;

  router.use(requireAuth);

  // Register /search before /:id so Express never treats "search" as an event ID
  router.get('/search', validateQuery(searchEventsQuerySchema), controller.search);
  router.get('/', controller.listUpcoming);
  router.get('/:id', controller.getById);

  router.post('/', requireAdmin, validateBody(createEventSchema), controller.create);
  router.put('/:id', requireAdmin, validateBody(updateEventSchema), controller.update);
  router.delete('/:id', requireAdmin, controller.remove);

  return router;
}
