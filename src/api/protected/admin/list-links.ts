import { Elysia } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { listAllLinks } from '@/domains/links/links.api';
import { AdminLinkPage, AdminListLinksQuery } from '@/domains/links/links.schema';
import { ErrorBody } from '@/lib/error.schema';

export const adminListLinksRoute = new Elysia().use(authPlugin).get(
  '/admin/links',
  async ({ query, status }) => {
    const page = await listAllLinks(query);
    if (!page) return status(400, { error: 'Invalid cursor', code: 'INVALID_CURSOR' });
    return page;
  },
  {
    admin: true,
    query: AdminListLinksQuery,
    response: { 200: AdminLinkPage, 400: ErrorBody },
  },
);
