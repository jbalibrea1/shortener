import { type Context, Elysia } from 'elysia';
import { auth } from '@/domains/auth/auth.api';
import { hasAdminRole } from '@/domains/auth/roles.shared';
import { getClientIp, withClientIpHeader } from '@/lib/client-ip';

const handleAuth = ({ request, server }: Context) =>
  auth.handler(withClientIpHeader(request, getClientIp(request, server)));

// parse: 'none' leaves the body stream unread for Better Auth.
const authRouteOptions = { parse: 'none', detail: { hide: true } } as const;

// Explicit GET/POST: an `.all()` route would lose to the SPA's GET /* (method routes match first).
export const authHandler = new Elysia({ name: 'infra.auth.handler' })
  .get('/auth/*', handleAuth, authRouteOptions)
  .post('/auth/*', handleAuth, authRouteOptions);

export const authPlugin = new Elysia({ name: 'infra.auth' })
  .macro({
    auth: {
      async resolve({ status, request: { headers } }) {
        const result = await auth.api.getSession({ headers });
        if (!result) return status(401, { error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return { user: result.user, session: result.session };
      },
    },
    optionalAuth: {
      async resolve({ request: { headers } }) {
        const result = await auth.api.getSession({ headers });
        return { user: result?.user ?? null };
      },
    },
  })
  // Named form so `admin` can extend `auth` and is typed with the `user` it resolves.
  .macro('admin', {
    auth: true,
    resolve({ user, status }) {
      if (!hasAdminRole(user.role)) return status(403, { error: 'Forbidden', code: 'FORBIDDEN' });
    },
  });
