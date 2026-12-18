import { Elysia } from 'elysia';
import { adminRoutes } from '@/api/protected/admin/index';
import { analyticsRoutes } from '@/api/protected/analytics/index';
import { linksProtectedRoutes } from '@/api/protected/links/index';
import { tagsRoutes } from '@/api/protected/tags/index';

// Session-protected routes. Profile (update-user, change-password, delete-user) is served by
// Better Auth under /api/auth.
export const protectedApi = new Elysia({ name: 'api.protected' })
  .use(linksProtectedRoutes)
  .use(analyticsRoutes)
  .use(tagsRoutes)
  .use(adminRoutes);
