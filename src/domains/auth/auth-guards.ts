import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { isAdmin, type Session, sessionQueryOptions } from '@/domains/auth/auth.queries';

interface GuardArgs {
  context: { queryClient: QueryClient };
  location: { href: string };
}

export async function requireSession({ context, location }: GuardArgs): Promise<Session> {
  const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
  if (!session) throw redirect({ to: '/login', search: { redirect: location.href } });
  return session;
}

export async function requireAdmin(args: GuardArgs): Promise<Session> {
  const session = await requireSession(args);
  if (!isAdmin(session.user)) throw redirect({ to: '/dashboard' });
  return session;
}

export async function redirectIfSignedIn({
  context,
  redirectTo,
}: {
  context: { queryClient: QueryClient };
  redirectTo: string | undefined;
}): Promise<void> {
  const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
  if (!session) return;
  if (redirectTo) throw redirect({ href: redirectTo });
  throw redirect({ to: '/dashboard' });
}

// Only same-origin relative paths, so `?redirect=` can never point at another site
// (`//evil.com`, `/\evil.com`, `https://...`).
export function safeRedirect(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return undefined;
  return value;
}

export interface AuthSearch {
  redirect?: string;
  error?: string;
}

const OAUTH_ERROR_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function validateAuthSearch(search: Record<string, unknown>): AuthSearch {
  const result: AuthSearch = {};
  const target = safeRedirect(search.redirect);
  if (target) result.redirect = target;
  if (typeof search.error === 'string' && OAUTH_ERROR_PATTERN.test(search.error)) {
    result.error = search.error;
  }
  return result;
}

const AUTH_PAGES = new Set(['/login', '/register']);

// Login search params after a 401 on `href`; null when already on an auth page, to avoid loops.
export function unauthorizedRedirect(href: string): AuthSearch | null {
  const pathname = href.split(/[?#]/, 1)[0] ?? href;
  if (AUTH_PAGES.has(pathname.replace(/\/+$/, '') || '/')) return null;
  const target = safeRedirect(href);
  return target ? { redirect: target } : {};
}

// Overlapping calls share the run in flight, so a burst of 401s clears the session and
// redirects only once.
export function dedupeInFlight(task: () => Promise<void>): () => Promise<void> {
  let inFlight: Promise<void> | null = null;
  return () => {
    inFlight ??= task().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
