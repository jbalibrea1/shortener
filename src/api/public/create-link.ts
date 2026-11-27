import { Elysia, t } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { createLink } from '@/domains/links/links.api';
import { CreateLinkBody, InvalidUrlBody, LinkItem } from '@/domains/links/links.schema';
import { URL_REJECTION_MESSAGES } from '@/domains/links/url-safety.shared';
import { ValidationErrorBody } from '@/lib/error.schema';

export const createLinkRoute = new Elysia().use(authPlugin).post(
  '/links',
  async ({ body, user, status }) => {
    const result = await createLink({ url: body.url, userId: user?.id ?? null });
    if (!result.ok) {
      return status(400, {
        error: URL_REJECTION_MESSAGES[result.reason],
        code: 'INVALID_URL' as const,
        reason: result.reason,
      });
    }
    return status(201, result.link);
  },
  {
    optionalAuth: true,
    body: CreateLinkBody,
    response: { 201: LinkItem, 400: t.Union([InvalidUrlBody, ValidationErrorBody]) },
  },
);
