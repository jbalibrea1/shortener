import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { clearSession, refreshSession } from '@/domains/auth/auth.queries';
import { authClient } from '@/domains/auth/auth-client';
import { unwrapAuth } from '@/domains/auth/auth-errors';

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

export function useChangeEmail() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (newEmail: string) => unwrapAuth(await authClient.changeEmail({ newEmail })),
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
    mutationFn: async (password: string) => unwrapAuth(await authClient.deleteUser({ password })),
    onSuccess: async () => {
      // Better Auth already revoked the session; leave the dashboard before clearing caches.
      await navigate({ to: '/' });
      clearSession(queryClient);
    },
  });
}
