import { Elysia } from 'elysia';
import { APP_ORIGINS } from '@/lib/app-origins';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface OriginCheckInput {
  method: string;
  path: string;
  origin: string | null;
  referer: string | null;
  hasCookie: boolean;
}

/** Our state-changing routes. Better Auth (/api/auth/*) runs its own origin check. */
function isGuardedRoute(method: string, path: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  if (!path.startsWith('/api/')) return false;
  return !path.startsWith('/api/auth/');
}

function originOfReferer(referer: string): string | null {
  return URL.canParse(referer) ? new URL(referer).origin : null;
}

/**
 * CSRF defence on top of SameSite=Lax cookies: a state-changing request is rejected when its
 * Origin (or, if absent, its Referer's origin) is not one of ours. When both are missing it is
 * only allowed without cookies: browsers always send Origin on cross-site POST/DELETE, so a
 * cookie-bearing mutation without either comes from something we cannot vouch for, while
 * anonymous API clients (curl, scripts creating links) keep working.
 */
export function isAllowedOrigin(input: OriginCheckInput, allowed: readonly string[]): boolean {
  if (!isGuardedRoute(input.method, input.path)) return true;

  const source = input.origin ?? (input.referer ? originOfReferer(input.referer) : null);
  if (input.origin === null && input.referer === null) return !input.hasCookie;
  return source !== null && allowed.includes(source);
}

/** onRequest hooks are always global: this guards every route, including future ones. */
export const originCheck = new Elysia({ name: 'infra.origin-check' }).onRequest(
  ({ request, status }) => {
    // GET (incl. the redirect hot path) returns before parsing the URL or reading headers.
    if (SAFE_METHODS.has(request.method)) return;
    const { headers } = request;
    const allowed = isAllowedOrigin(
      {
        method: request.method,
        path: new URL(request.url).pathname,
        origin: headers.get('origin'),
        referer: headers.get('referer'),
        hasCookie: headers.has('cookie'),
      },
      APP_ORIGINS,
    );
    if (!allowed)
      return status(403, { error: 'Cross-origin request rejected', code: 'BAD_ORIGIN' });
  },
);
