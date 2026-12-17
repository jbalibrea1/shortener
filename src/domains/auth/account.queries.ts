import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { clearSession, refreshSession } from '@/domains/auth/auth.queries';
import { authClient } from '@/domains/auth/auth-client';
import { unwrapAuth } from '@/domains/auth/auth-errors';
import type { OAuthProvider } from '@/domains/auth/oauth-providers.shared';
import { ApiError, api } from '@/lib/api-client';

export const authProvidersQueryOptions = queryOptions({
  queryKey: ['auth', 'providers'] as const,
  queryFn: async () => {
    const response = await api.api['auth-providers'].get();
    if (response.error) throw new ApiError(response.status, response.error.value);
    return response.data.providers;
  },
  staleTime: Infinity,
});

export function useAuthProviders() {
  return useQuery(authProvidersQueryOptions);
}

export const userAccountsQueryOptions = queryOptions({
  queryKey: ['auth', 'accounts'] as const,
  queryFn: async () => unwrapAuth(await authClient.listAccounts()),
});

export function useUserAccounts() {
  return useQuery(userAccountsQueryOptions);
}

export function useSocialSignIn() {
  return useMutation({
    mutationFn: async (input: {
      provider: OAuthProvider;
      callbackURL: string;
      errorCallbackURL: string;
    }) => unwrapAuth(await authClient.signIn.social(input)),
  });
}

export function useSignIn() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { email: string; password: string }) =>
      unwrapAuth(await authClient.signIn.email(input)),
    onSuccess: () => refreshSession(queryClient),
  });
}

export function useSignUp() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { name: string; email: string; password: string }) =>
      unwrapAuth(await authClient.signUp.email(input)),
    onSuccess: () => refreshSession(queryClient),
  });
}

export function useUpdateName() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (name: string) => unwrapAuth(await authClient.updateUser({ name })),
    onSuccess: () => refreshSession(queryClient),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: async (input: { currentPassword: string; newPassword: string }) =>
      unwrapAuth(await authClient.changePassword({ ...input, revokeOtherSessions: true })),
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useMutation({
    mutationFn: async (password?: string) =>
      unwrapAuth(await authClient.deleteUser(password ? { password } : {})),
    onSuccess: async () => {
      // Better Auth already revoked the session; leave the dashboard before clearing caches.
      await navigate({ to: '/' });
      clearSession(queryClient);
    },
  });
}
