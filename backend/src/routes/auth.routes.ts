import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AuthController } from '../controllers/auth.controller';
import type { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  safeTextString,
  strongPasswordSchema,
  validateBody,
} from '../middleware/validate.middleware';

const registerSchema = z.object({
  name: safeTextString('Name', 2, 100),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .max(254, 'Email must not exceed 254 characters')
    .email('Invalid email address'),
  password: strongPasswordSchema,
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .max(254, 'Email must not exceed 254 characters')
    .email('Invalid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(128, 'Password is too long'),
});

const updateProfileSchema = z
  .object({
    name: safeTextString('Name', 2, 100).optional(),
    currentPassword: z.string().min(1, 'Current password is required').optional(),
    newPassword: strongPasswordSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.newPassword !== undefined, {
    message: 'Provide a name or newPassword to update',
  });

export function createAuthRouter(
  controller: AuthController,
  authMiddleware?: ReturnType<typeof createAuthMiddleware>,
  authRateLimiter?: RequestHandler
): Router {
  const router = Router();
  const limiters: RequestHandler[] = authRateLimiter ? [authRateLimiter] : [];

  router.post('/register', ...limiters, validateBody(registerSchema), controller.register);
  router.post('/login', ...limiters, validateBody(loginSchema), controller.login);

  if (authMiddleware) {
    router.post('/logout', authMiddleware.requireAuth, controller.logout);
    router.get('/me', authMiddleware.requireAuth, controller.me);
    router.patch(
      '/me',
      authMiddleware.requireAuth,
      validateBody(updateProfileSchema),
      controller.updateMe
    );
  }

  return router;
}
