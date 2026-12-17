import { Elysia } from 'elysia';
import { ENABLED_OAUTH_PROVIDERS } from '@/domains/auth/auth.api';
import { AuthProvidersResponseSchema } from '@/domains/auth/oauth.schema';

export const authProvidersRoute = new Elysia().get(
  '/auth-providers',
  () => ({ providers: [...ENABLED_OAUTH_PROVIDERS] }),
  {
    response: {
      200: AuthProvidersResponseSchema,
    },
  },
);
