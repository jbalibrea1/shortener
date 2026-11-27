import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { authClient } from '@/domains/auth/auth-client';
import { unwrapAuth } from '@/domains/auth/auth-errors';
import { hasAdminRole } from '@/domains/auth/roles.shared';

export type Session = typeof authClient.$Infer.Session;
export type SessionUser = Session['user'];

export const sessionQueryKey = ['session'] as const;

/**
 * Single source of truth for the session on the client (header, guards, settings). Route guards
 * read it with `ensureQueryData`, so after signing in/out call `refreshSession` / `clearSession`.
 */
export const sessionQueryOptions = queryOptions({
  queryKey: sessionQueryKey,
  queryFn: async (): Promise<Session | null> => {
    // Dynamic import keeps Better Auth's client (~37 kB) out of the entry chunk: route guards
    // live there, but only need it once a session is actually requested.
    const { authClient } = await import('@/domains/auth/auth-client');
    return unwrapAuth(await authClient.getSession());
  },
  staleTime: 5 * 60_000,
});

/** Refetches the session ignoring the cache (used right after sign in / profile changes). */
export function refreshSession(queryClient: QueryClient): Promise<Session | null> {
  return queryClient.fetchQuery({ ...sessionQueryOptions, staleTime: 0 });
}

/** Marks the user as signed out and drops every cached query that belonged to them. */
export function clearSession(queryClient: QueryClient): void {
  queryClient.setQueryData(sessionQueryKey, null);
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionQueryKey[0] });
}

export function useSession() {
  return useQuery(sessionQueryOptions);
}

/** Current user, or null while loading / signed out. */
export function useSessionUser(): SessionUser | null {
  return useSession().data?.user ?? null;
}

export function isAdmin(user: Pick<SessionUser, 'role'> | null | undefined): boolean {
  return hasAdminRole(user?.role);
}

export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useMutation({
    mutationFn: async () => {
      const { authClient } = await import('@/domains/auth/auth-client');
      return unwrapAuth(await authClient.signOut());
    },
    onSuccess: async () => {
      // Leave protected pages first so their queries do not refetch (and 401) once cleared.
      await navigate({ to: '/' });
      clearSession(queryClient);
    },
  });
}
