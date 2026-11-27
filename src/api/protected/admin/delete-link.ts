import { Elysia } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { ADMIN_RATE_LIMIT, rateLimitPlugin } from '@/api/infra/rate-limit';
import { deleteAnyLink } from '@/domains/links/links.api';
import { DeletedBody, LinkCodeParams } from '@/domains/links/links.schema';
import { ErrorBody } from '@/lib/error.schema';

export const adminDeleteLinkRoute = new Elysia()
  .use(authPlugin)
  .use(rateLimitPlugin)
  .delete(
    '/admin/links/:code',
    async ({ params, status }) => {
      const deleted = await deleteAnyLink(params.code);
      if (!deleted) return status(404, { error: 'Link not found', code: 'NOT_FOUND' });
      return { success: true as const };
    },
    {
      admin: true,
      rateLimit: ADMIN_RATE_LIMIT,
      params: LinkCodeParams,
      response: { 200: DeletedBody, 404: ErrorBody, 429: ErrorBody },
    },
  );
