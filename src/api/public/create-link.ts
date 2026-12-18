import { Elysia, t } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { rateLimitPlugin } from '@/api/infra/rate-limit';
import { createLink } from '@/domains/links/links.api';
import { CreateLinkBody, InvalidUrlBody, LinkItem } from '@/domains/links/links.schema';
import { URL_REJECTION_MESSAGES } from '@/domains/links/url-rules.shared';
import { ErrorBody, ValidationErrorBody } from '@/lib/error.schema';

export const createLinkRoute = new Elysia()
  .use(authPlugin)
  .use(rateLimitPlugin)
  .post(
    '/links',
    async ({ body, user, status }) => {
      const result = await createLink({
        url: body.url,
        userId: user?.id ?? null,
        customCode: body.customCode,
        expiresAt: body.expiresAt,
        maxClicks: body.maxClicks,
        tagIds: body.tagIds,
      });
      if (!result.ok) {
        if (result.kind === 'invalid_url') {
          return status(400, {
            error: URL_REJECTION_MESSAGES[result.reason],
            code: 'INVALID_URL' as const,
            reason: result.reason,
          });
        }
        if (result.kind === 'auth_required') {
          return status(401, {
            error: 'Authentication required',
            code: 'UNAUTHORIZED',
          });
        }
        if (result.kind === 'code_taken') {
          return status(409, { error: 'Alias already in use', code: 'CODE_TAKEN' });
        }
        if (result.kind === 'invalid_expiry') {
          return status(400, { error: 'Invalid expiration date', code: 'INVALID_EXPIRY' });
        }
        return status(400, { error: 'Invalid or reserved alias', code: 'INVALID_CODE' });
      }
      return status(201, result.link);
    },
    {
      optionalAuth: true,
      rateLimit: { name: 'links:create', windowSec: 60, ip: 20, user: 60 },
      body: CreateLinkBody,
      response: {
        201: LinkItem,
        400: t.Union([InvalidUrlBody, ValidationErrorBody, ErrorBody]),
        401: ErrorBody,
        409: ErrorBody,
        429: ErrorBody,
      },
    },
  );
