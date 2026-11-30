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

// Better Auth (/api/auth/*) runs its own origin check.
function isGuardedRoute(method: string, path: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  if (!path.startsWith('/api/')) return false;
  return !path.startsWith('/api/auth/');
}

function originOfReferer(referer: string): string | null {
  return URL.canParse(referer) ? new URL(referer).origin : null;
}

/** CSRF defence on top of SameSite=Lax: the Origin (or Referer) of a mutation must be ours. */
export function isAllowedOrigin(input: OriginCheckInput, allowed: readonly string[]): boolean {
  if (!isGuardedRoute(input.method, input.path)) return true;

  const source = input.origin ?? (input.referer ? originOfReferer(input.referer) : null);
  // Browsers always send Origin cross-site; without either, only cookieless clients (curl) pass.
  if (input.origin === null && input.referer === null) return !input.hasCookie;
  return source !== null && allowed.includes(source);
}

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
