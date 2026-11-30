import { infiniteQueryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { authClient } from '@/domains/auth/auth-client';
import { unwrapAuth } from '@/domains/auth/auth-errors';
import type { ADMIN_ROLE } from '@/domains/auth/roles.shared';

const PAGE_SIZE = 20;

export const adminUserKeys = {
  all: ['admin', 'users'] as const,
  list: (search: string) => [...adminUserKeys.all, search] as const,
};

async function fetchUsersPage(search: string, offset: number) {
  const result = await authClient.admin.listUsers({
    query: {
      limit: PAGE_SIZE,
      offset,
      sortBy: 'createdAt',
      sortDirection: 'desc',
      ...(search ? { searchValue: search, searchField: 'email', searchOperator: 'contains' } : {}),
    },
  });
  return unwrapAuth(result);
}

export type AdminUsersPage = Awaited<ReturnType<typeof fetchUsersPage>>;
export type AdminUser = AdminUsersPage['users'][number];
export type UserRole = typeof ADMIN_ROLE | 'user';

export function adminUsersInfiniteQueryOptions(search: string) {
  return infiniteQueryOptions({
    queryKey: adminUserKeys.list(search),
    queryFn: ({ pageParam }) => fetchUsersPage(search, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, page) => sum + page.users.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
  });
}

type UserAction =
  | { type: 'set-role'; userId: string; role: UserRole }
  | { type: 'ban'; userId: string }
  | { type: 'unban'; userId: string }
  | { type: 'remove'; userId: string };

async function runUserAction(action: UserAction): Promise<void> {
  switch (action.type) {
    case 'set-role':
      unwrapAuth(await authClient.admin.setRole({ userId: action.userId, role: action.role }));
      return;
    case 'ban':
      unwrapAuth(await authClient.admin.banUser({ userId: action.userId }));
      return;
    case 'unban':
      unwrapAuth(await authClient.admin.unbanUser({ userId: action.userId }));
      return;
    case 'remove':
      unwrapAuth(await authClient.admin.removeUser({ userId: action.userId }));
      return;
  }
}

/** Role / ban / removal actions on a user. Refetches the user list (and links, on removal). */
export function useAdminUserAction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: runUserAction,
    onSettled: (_data, _error, action) => {
      void queryClient.invalidateQueries({ queryKey: adminUserKeys.all });
      if (action.type === 'remove')
        void queryClient.invalidateQueries({ queryKey: ['admin', 'links'] });
    },
  });
}
