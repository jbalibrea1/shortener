import { Elysia, t } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { rateLimitPlugin } from '@/api/infra/rate-limit';
import { updateUserLink } from '@/domains/links/links.api';
import {
  InvalidUrlBody,
  LinkCodeParams,
  LinkItem,
  UpdateLinkBody,
} from '@/domains/links/links.schema';
import { URL_REJECTION_MESSAGES } from '@/domains/links/url-rules.shared';
import { ErrorBody, ValidationErrorBody } from '@/lib/error.schema';

export const updateLinkRoute = new Elysia()
  .use(authPlugin)
  .use(rateLimitPlugin)
  .patch(
    '/links/:code',
    async ({ user, params, body, status }) => {
      const result = await updateUserLink(user.id, params.code, body);
      if (!result.ok) {
        if (result.kind === 'invalid_url') {
          return status(400, {
            error: URL_REJECTION_MESSAGES[result.reason],
            code: 'INVALID_URL' as const,
            reason: result.reason,
          });
        }
        if (result.kind === 'invalid_expiry') {
          return status(400, { error: 'Invalid expiration date', code: 'INVALID_EXPIRY' });
        }
        return status(404, { error: 'Link not found', code: 'NOT_FOUND' });
      }
      return result.link;
    },
    {
      auth: true,
      rateLimit: { name: 'links:update', windowSec: 60, user: 60 },
      params: LinkCodeParams,
      body: UpdateLinkBody,
      response: {
        200: LinkItem,
        400: t.Union([InvalidUrlBody, ValidationErrorBody, ErrorBody]),
        401: ErrorBody,
        404: ErrorBody,
        429: ErrorBody,
      },
    },
  );
