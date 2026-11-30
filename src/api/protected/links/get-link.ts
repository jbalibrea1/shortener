import { Elysia } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { getUserLink } from '@/domains/links/links.api';
import { LinkCodeParams, LinkItem } from '@/domains/links/links.schema';
import { ErrorBody } from '@/lib/error.schema';

export const getLinkRoute = new Elysia().use(authPlugin).get(
  '/links/:code',
  async ({ user, params, status }) => {
    const link = await getUserLink(user.id, params.code);
    if (!link) return status(404, { error: 'Link not found', code: 'NOT_FOUND' });
    return link;
  },
  {
    auth: true,
    params: LinkCodeParams,
    response: { 200: LinkItem, 404: ErrorBody },
  },
);
