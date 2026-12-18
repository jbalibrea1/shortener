import { Elysia, t } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { rateLimitPlugin } from '@/api/infra/rate-limit';
import { createUserTag, deleteUserTag, listUserTags } from '@/domains/links/tags.api';
import { CreateTagBody, TagIdParams, TagItem } from '@/domains/links/tags.schema';
import { ErrorBody, ValidationErrorBody } from '@/lib/error.schema';

export const tagsRoutes = new Elysia({ name: 'api.protected.tags' })
  .use(authPlugin)
  .use(rateLimitPlugin)
  .get('/tags', async ({ user }) => listUserTags(user.id), {
    auth: true,
    response: {
      200: t.Array(TagItem),
      401: ErrorBody,
    },
  })
  .post(
    '/tags',
    async ({ user, body, status }) => {
      const result = await createUserTag(user.id, body);
      if (!result.ok) {
        if (result.kind === 'duplicate') {
          return status(409, { error: 'Tag already exists', code: 'TAG_EXISTS' });
        }
        return status(400, { error: 'Invalid tag name', code: 'INVALID_TAG' });
      }
      return status(201, result.tag);
    },
    {
      auth: true,
      rateLimit: { name: 'tags:create', windowSec: 60, user: 60 },
      body: CreateTagBody,
      response: {
        201: TagItem,
        400: t.Union([ValidationErrorBody, ErrorBody]),
        401: ErrorBody,
        409: ErrorBody,
        429: ErrorBody,
      },
    },
  )
  .delete(
    '/tags/:id',
    async ({ user, params, status }) => {
      const deleted = await deleteUserTag(user.id, params.id);
      if (!deleted) return status(404, { error: 'Tag not found', code: 'NOT_FOUND' });
      return { success: true as const };
    },
    {
      auth: true,
      rateLimit: { name: 'tags:delete', windowSec: 60, user: 60 },
      params: TagIdParams,
      response: {
        200: t.Object({ success: t.Literal(true) }),
        401: ErrorBody,
        404: ErrorBody,
        429: ErrorBody,
      },
    },
  );
