import { Router } from 'express';
import { z } from 'zod';
import type { AuthController } from '../controllers/auth.controller';
import type { createAuthMiddleware } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';

const registerSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must not exceed 100 characters'),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Invalid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must not exceed 128 characters'),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Invalid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
});

const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name must not exceed 100 characters')
      .optional(),
    currentPassword: z.string().min(1, 'Current password is required').optional(),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(128, 'Password must not exceed 128 characters')
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.newPassword !== undefined, {
    message: 'Provide a name or newPassword to update',
  });

export function createAuthRouter(
  controller: AuthController,
  authMiddleware?: ReturnType<typeof createAuthMiddleware>
): Router {
  const router = Router();

  router.post('/register', validateBody(registerSchema), controller.register);
  router.post('/login', validateBody(loginSchema), controller.login);

  if (authMiddleware) {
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
