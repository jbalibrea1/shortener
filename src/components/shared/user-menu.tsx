import { Link } from '@tanstack/react-router';
import { LayoutDashboardIcon, LogOutIcon, SettingsIcon, ShieldIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { isAdmin, type SessionUser, useSignOut } from '@/domains/auth/auth.queries';
import { cn } from '@/lib/utils';

function initials(user: SessionUser): string {
  const source = user.name.trim() || user.email;
  const parts = source.split(/\s+/).filter(Boolean);
  const letters =
    parts.length > 1 ? `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}` : source.slice(0, 2);
  return letters.toUpperCase();
}

export function UserAvatar({ user, className }: { user: SessionUser; className?: string }) {
  return (
    <Avatar className={cn('size-8 rounded-lg after:rounded-lg', className)}>
      <AvatarFallback className="rounded-lg bg-muted text-xs font-semibold text-foreground">
        {initials(user)}
      </AvatarFallback>
    </Avatar>
  );
}

/** Avatar + name + email, as shown in the sidebar trigger and the menu label. */
export function UserIdentity({ user }: { user: SessionUser }) {
  return (
    <>
      <UserAvatar user={user} />
      <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{user.name || 'Sin nombre'}</span>
        <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
      </span>
    </>
  );
}

/** Menu body shared by the header avatar menu and the sidebar user menu. */
export function UserMenuItems({ user }: { user: SessionUser }) {
  const signOut = useSignOut();

  return (
    <>
      <DropdownMenuLabel className="flex items-center gap-2 font-normal">
        <UserIdentity user={user} />
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem asChild>
          <Link to="/dashboard">
            <LayoutDashboardIcon aria-hidden="true" />
            Panel
          </Link>
        </DropdownMenuItem>
        {isAdmin(user) && (
          <DropdownMenuItem asChild>
            <Link to="/admin">
              <ShieldIcon aria-hidden="true" />
              Administración
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/dashboard/settings">
            <SettingsIcon aria-hidden="true" />
            Ajustes
          </Link>
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        disabled={signOut.isPending}
        onSelect={() =>
          signOut.mutate(undefined, {
            onError: () => toast.error('No se ha podido cerrar la sesión.'),
          })
        }
      >
        <LogOutIcon aria-hidden="true" />
        Salir
      </DropdownMenuItem>
    </>
  );
}

/** Avatar-only account menu for the public header. */
export function UserMenu({ user, className }: { user: SessionUser; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn('rounded-lg', className)}
          aria-label={`Menú de usuario: ${user.name || user.email}`}
        >
          <UserAvatar user={user} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <UserMenuItems user={user} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
