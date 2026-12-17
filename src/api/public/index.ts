import { Elysia } from 'elysia';
import { authProvidersRoute } from '@/api/public/auth-providers';
import { createLinkRoute } from '@/api/public/create-link';

// Anonymous routes under /api. The /:code redirect (redirect.ts) is mounted at the root by app.ts.
export const publicApi = new Elysia({ name: 'api.public' })
  .use(authProvidersRoute)
  .use(createLinkRoute);
