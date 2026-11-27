import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { isAdmin, type Session, sessionQueryOptions } from '@/domains/auth/auth.queries';

interface GuardArgs {
  context: { queryClient: QueryClient };
  location: { href: string };
}

/** `beforeLoad` guard: sends anonymous visitors to /login and returns the session otherwise. */
export async function requireSession({ context, location }: GuardArgs): Promise<Session> {
  const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
  if (!session) throw redirect({ to: '/login', search: { redirect: location.href } });
  return session;
}

/** `beforeLoad` guard for admin-only routes: non-admins go back to their dashboard. */
export async function requireAdmin(args: GuardArgs): Promise<Session> {
  const session = await requireSession(args);
  if (!isAdmin(session.user)) throw redirect({ to: '/dashboard' });
  return session;
}

/** `beforeLoad` guard for /login and /register: signed-in users skip straight to the app. */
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

/**
 * Only same-origin relative paths are accepted as post-login destinations, so `?redirect=` can
 * never send the user to another site (`//evil.com`, `/\evil.com`, `https://...`).
 */
export function safeRedirect(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return undefined;
  return value;
}

export interface AuthSearch {
  redirect?: string;
}

export function validateAuthSearch(search: Record<string, unknown>): AuthSearch {
  const target = safeRedirect(search.redirect);
  return target ? { redirect: target } : {};
}
