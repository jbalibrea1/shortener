import { Elysia } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { deleteUserLink } from '@/domains/links/links.api';
import { DeletedBody, LinkCodeParams } from '@/domains/links/links.schema';
import { ErrorBody } from '@/lib/error.schema';

export const deleteLinkRoute = new Elysia().use(authPlugin).delete(
  '/links/:code',
  async ({ user, params, status }) => {
    const deleted = await deleteUserLink(user.id, params.code);
    if (!deleted) return status(404, { error: 'Link not found', code: 'NOT_FOUND' });
    return { success: true as const };
  },
  {
    auth: true,
    params: LinkCodeParams,
    response: { 200: DeletedBody, 404: ErrorBody },
  },
);
