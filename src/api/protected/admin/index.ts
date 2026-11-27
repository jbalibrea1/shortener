import { Elysia } from 'elysia';
import { adminDeleteLinkRoute } from '@/api/protected/admin/delete-link';
import { adminListLinksRoute } from '@/api/protected/admin/list-links';

// Link moderation. User management uses Better Auth's admin endpoints (/api/auth/admin/*).
export const adminRoutes = new Elysia({ name: 'api.protected.admin' })
  .use(adminListLinksRoute)
  .use(adminDeleteLinkRoute);
