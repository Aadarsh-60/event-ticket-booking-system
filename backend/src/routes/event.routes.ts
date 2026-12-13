import { Router } from 'express';
import { z } from 'zod';
import type { EventController } from '../controllers/event.controller';
import type { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  resourceIdParamsSchema,
  safeTextString,
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware';

const isoDateTimeString = z
  .string({ required_error: 'dateTime is required' })
  .trim()
  .refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: 'Invalid ISO date/time string',
  });

const eventCodeSchema = z
  .string({ required_error: 'eventCode is required' })
  .trim()
  .min(2, 'eventCode must be at least 2 characters')
  .max(50, 'eventCode must not exceed 50 characters')
  .regex(/^[a-zA-Z0-9_-]+$/, 'eventCode may only contain letters, numbers, hyphens, and underscores');

const createEventSchema = z.object({
  eventCode: eventCodeSchema,
  name: safeTextString('name', 2, 150),
  venue: safeTextString('venue', 2, 150),
  category: safeTextString('category', 2, 50),
  dateTime: isoDateTimeString,
  ticketPrice: z
    .number({ required_error: 'ticketPrice is required' })
    .finite('ticketPrice must be a finite number')
    .min(0, 'ticketPrice cannot be negative')
    .max(1_000_000, 'ticketPrice cannot exceed 1,000,000'),
  seatsAvailable: z
    .number({ required_error: 'seatsAvailable is required' })
    .int('seatsAvailable must be a whole number')
    .min(1, 'seatsAvailable must be at least 1')
    .max(1_000_000, 'seatsAvailable cannot exceed 1,000,000'),
});

const updateEventSchema = z
  .object({
    eventCode: eventCodeSchema.optional(),
    name: safeTextString('name', 2, 150).optional(),
    venue: safeTextString('venue', 2, 150).optional(),
    category: safeTextString('category', 2, 50).optional(),
    dateTime: isoDateTimeString.optional(),
    ticketPrice: z
      .number()
      .finite('ticketPrice must be a finite number')
      .min(0, 'ticketPrice cannot be negative')
      .max(1_000_000, 'ticketPrice cannot exceed 1,000,000')
      .optional(),
    totalSeats: z
      .number()
      .int('totalSeats must be a whole number')
      .min(1, 'totalSeats must be at least 1')
      .max(1_000_000, 'totalSeats cannot exceed 1,000,000')
      .optional(),
    seatsAvailable: z
      .number()
      .int('seatsAvailable must be a whole number')
      .min(0, 'seatsAvailable cannot be negative')
      .max(1_000_000, 'seatsAvailable cannot exceed 1,000,000')
      .optional(),
  })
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

const optionalIntQuery = (minVal: number, maxVal: number, fieldName: string) =>
  z.preprocess(
    (val) => (val === '' || val === undefined ? undefined : Number(val)),
    z
      .number()
      .int(`${fieldName} must be an integer`)
      .min(minVal, `${fieldName} must be at least ${minVal}`)
      .max(maxVal, `${fieldName} cannot exceed ${maxVal}`)
      .optional()
  );

export const listEventsQuerySchema = z.object({
  includePast: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  includeCancelled: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  sortBy: z.enum(['dateTime', 'ticketPrice', 'name', 'seatsAvailable']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  page: optionalIntQuery(1, 10000, 'page'),
  limit: optionalIntQuery(1, 100, 'limit'),
});

const searchEventsQuerySchema = listEventsQuerySchema.extend({
  name: z.string().trim().max(150).optional(),
  venue: z.string().trim().max(150).optional(),
  category: z.string().trim().max(50).optional(),
  startDate: optionalDateQuery,
  endDate: optionalDateQuery,
  minPrice: optionalNumberQuery,
  maxPrice: optionalNumberQuery,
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
  router.get('/', validateQuery(listEventsQuerySchema), controller.listUpcoming);
  router.get('/:id', validateParams(resourceIdParamsSchema), controller.getById);

  router.post('/', requireAdmin, validateBody(createEventSchema), controller.create);
  router.put(
    '/:id',
    requireAdmin,
    validateParams(resourceIdParamsSchema),
    validateBody(updateEventSchema),
    controller.update
  );
  router.post(
    '/:id/cancel',
    requireAdmin,
    validateParams(resourceIdParamsSchema),
    controller.cancel
  );
  router.delete(
    '/:id',
    requireAdmin,
    validateParams(resourceIdParamsSchema),
    controller.remove
  );

  return router;
}
