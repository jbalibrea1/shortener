import { type Context, Elysia } from 'elysia';
import { auth } from '@/domains/auth/auth.api';
import { hasAdminRole } from '@/domains/auth/roles.shared';
import { getClientIp, withClientIpHeader } from '@/lib/client-ip';

const handleAuth = ({ request, server }: Context) =>
  auth.handler(withClientIpHeader(request, getClientIp(request, server)));

const authRouteOptions = { parse: 'none', detail: { hide: true } } as const;

/**
 * Better Auth handler for /api/auth/* (mounted under the /api prefix). GET and POST are
 * registered explicitly (Better Auth only uses those): an `.all()` route loses to the SPA's
 * GET /* because Elysia matches method-specific routes first. `parse: 'none'` keeps Elysia from
 * consuming the body so Better Auth reads the original request stream.
 */
export const authHandler = new Elysia({ name: 'infra.auth.handler' })
  .get('/auth/*', handleAuth, authRouteOptions)
  .post('/auth/*', handleAuth, authRouteOptions);

/**
 * Macros for route options:
 * - `auth: true`   401 without a valid session; exposes `user` and `session`.
 * - `admin: true`  like `auth`, plus 403 unless the user has the admin role.
 * - `optionalAuth: true`  never rejects; exposes `user` (null when anonymous).
 */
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
