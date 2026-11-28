import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  BanIcon,
  MoreHorizontalIcon,
  ShieldIcon,
  ShieldOffIcon,
  Trash2Icon,
  UndoIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LoadMoreButton } from '@/components/shared/load-more-button';
import { QueryError } from '@/components/shared/query-error';
import { SearchInput } from '@/components/shared/search-input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  type AdminUser,
  adminUsersInfiniteQueryOptions,
  useAdminUserAction,
} from '@/domains/auth/admin-users.queries';
import { isAdmin, refreshSession, useSessionUser } from '@/domains/auth/auth.queries';
import { authErrorMessage } from '@/domains/auth/auth-errors';
import { ADMIN_ROLE } from '@/domains/auth/roles.shared';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { formatDate } from '@/lib/format';

type PendingConfirm =
  | { type: 'ban'; user: AdminUser }
  | { type: 'remove'; user: AdminUser }
  | { type: 'demote-self'; user: AdminUser };

const CONFIRM_COPY: Record<
  PendingConfirm['type'],
  { title: string; body: string; action: string }
> = {
  ban: {
    title: '¿Bloquear a este usuario?',
    body: 'No podrá iniciar sesión y se cerrarán sus sesiones. Sus enlaces seguirán funcionando.',
    action: 'Bloquear',
  },
  remove: {
    title: '¿Eliminar a este usuario?',
    body: 'Se borrarán su cuenta, sus enlaces y sus estadísticas. No se puede deshacer.',
    action: 'Eliminar',
  },
  'demote-self': {
    title: '¿Quitarte el rol de administrador?',
    body: 'Perderás el acceso a esta página inmediatamente.',
    action: 'Quitar rol',
  },
};

function UserActions({
  user,
  isSelf,
  isBusy,
  onAction,
  onConfirm,
}: {
  user: AdminUser;
  isSelf: boolean;
  isBusy: boolean;
  onAction: (action: 'promote' | 'demote' | 'unban') => void;
  onConfirm: (confirm: PendingConfirm) => void;
}) {
  const admin = isAdmin(user);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={isBusy}
          aria-label={`Acciones para ${user.email}`}
        >
          {isBusy ? <Spinner /> : <MoreHorizontalIcon aria-hidden="true" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {admin ? (
          <DropdownMenuItem
            onSelect={() =>
              isSelf ? onConfirm({ type: 'demote-self', user }) : onAction('demote')
            }
          >
            <ShieldOffIcon aria-hidden="true" />
            Quitar admin
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onAction('promote')}>
            <ShieldIcon aria-hidden="true" />
            Hacer admin
          </DropdownMenuItem>
        )}
        {user.banned ? (
          <DropdownMenuItem onSelect={() => onAction('unban')}>
            <UndoIcon aria-hidden="true" />
            Desbloquear
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled={isSelf} onSelect={() => onConfirm({ type: 'ban', user })}>
            <BanIcon aria-hidden="true" />
            Bloquear
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={isSelf}
          onSelect={() => onConfirm({ type: 'remove', user })}
        >
          <Trash2Icon aria-hidden="true" />
          Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AdminUsersPanel() {
  const currentUser = useSessionUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const term = useDebouncedValue(search.trim());
  const usersQuery = useInfiniteQuery({
    ...adminUsersInfiniteQueryOptions(term),
    placeholderData: keepPreviousData,
  });
  const userAction = useAdminUserAction();
  const users = usersQuery.data?.pages.flatMap((page) => page.users) ?? [];

  const run = (
    user: AdminUser,
    action: 'promote' | 'demote' | 'unban' | 'ban' | 'remove',
    successMessage: string,
  ) => {
    const isSelf = user.id === currentUser?.id;
    const mutation =
      action === 'promote' || action === 'demote'
        ? ({
            type: 'set-role',
            userId: user.id,
            role: action === 'promote' ? ADMIN_ROLE : 'user',
          } as const)
        : ({ type: action, userId: user.id } as const);

    userAction.mutate(mutation, {
      onSuccess: async () => {
        toast.success(successMessage);
        if (isSelf && action === 'demote') {
          await refreshSession(queryClient);
          await navigate({ to: '/dashboard' });
        }
      },
      onError: (error) =>
        toast.error(authErrorMessage(error, 'No se ha podido completar la acción.')),
    });
  };

  const onAction = (user: AdminUser, action: 'promote' | 'demote' | 'unban') => {
    const messages = {
      promote: `${user.email} ahora es administrador`,
      demote: `${user.email} ya no es administrador`,
      unban: `${user.email} se ha desbloqueado`,
    };
    run(user, action, messages[action]);
  };

  const onConfirmed = () => {
    if (!confirm) return;
    const { type, user } = confirm;
    if (type === 'ban') run(user, 'ban', `${user.email} se ha bloqueado`);
    else if (type === 'remove') run(user, 'remove', `${user.email} se ha eliminado`);
    else run(user, 'demote', 'Ya no eres administrador');
    setConfirm(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <SearchInput
        id="admin-users-search"
        label="Buscar por email"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {usersQuery.isPending ? (
        <div
          className="flex flex-col gap-2"
          role="status"
          aria-busy="true"
          aria-label="Cargando usuarios"
        >
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : usersQuery.isError ? (
        <QueryError error={usersQuery.error} onRetry={() => void usersQuery.refetch()} />
      ) : users.length === 0 ? (
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyTitle>Sin resultados</EmptyTitle>
            <EmptyDescription>Ningún usuario coincide con «{term}».</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <caption className="sr-only">Usuarios</caption>
              <TableHeader className="bg-muted/60 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Usuario</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="hidden sm:table-cell">Alta</TableHead>
                  <TableHead className="w-14 pr-4 text-right">
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => {
                  const isSelf = user.id === currentUser?.id;
                  return (
                    <TableRow key={user.id} data-testid={`user-row-${user.email}`}>
                      <TableCell className="py-3 pl-4">
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-medium">
                            {user.name || 'Sin nombre'}
                            {isSelf && <span className="text-muted-foreground"> (tú)</span>}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {user.email}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={isAdmin(user) ? 'default' : 'secondary'}>
                          {isAdmin(user) ? 'Admin' : 'Usuario'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {user.banned ? (
                          <Badge variant="destructive">Bloqueado</Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">
                            Activo
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">
                        {formatDate(user.createdAt)}
                      </TableCell>
                      <TableCell className="pr-4">
                        <div className="flex justify-end">
                          <UserActions
                            user={user}
                            isSelf={isSelf}
                            isBusy={userAction.isPending && userAction.variables.userId === user.id}
                            onAction={(action) => onAction(user, action)}
                            onConfirm={setConfirm}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <LoadMoreButton
            hasNextPage={usersQuery.hasNextPage}
            isFetchingNextPage={usersQuery.isFetchingNextPage}
            onLoadMore={() => void usersQuery.fetchNextPage()}
          />
        </>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          {confirm && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{CONFIRM_COPY[confirm.type].title}</AlertDialogTitle>
                <AlertDialogDescription>
                  <span className="font-medium">{confirm.user.email}</span>.{' '}
                  {CONFIRM_COPY[confirm.type].body}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={onConfirmed}>
                  {CONFIRM_COPY[confirm.type].action}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
