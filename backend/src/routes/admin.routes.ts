import { Router } from 'express';
import type { AdminController } from '../controllers/admin.controller';
import type { createAuthMiddleware } from '../middleware/auth.middleware';

export function createAdminRouter(
  controller: AdminController,
  authMiddleware: ReturnType<typeof createAuthMiddleware>
): Router {
  const router = Router();
  const { requireAuth, requireAdmin } = authMiddleware;

  router.use(requireAuth, requireAdmin);
  router.get('/dashboard', controller.getDashboard);

  return router;
}
