import { Elysia } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { listUserLinks } from '@/domains/links/links.api';
import { LinkPage, ListLinksQuery } from '@/domains/links/links.schema';
import { ErrorBody } from '@/lib/error.schema';

export const listLinksRoute = new Elysia().use(authPlugin).get(
  '/links',
  async ({ user, query, status }) => {
    const page = await listUserLinks(user.id, query);
    if (!page) return status(400, { error: 'Invalid cursor', code: 'INVALID_CURSOR' });
    return page;
  },
  {
    auth: true,
    query: ListLinksQuery,
    response: { 200: LinkPage, 400: ErrorBody },
  },
);
