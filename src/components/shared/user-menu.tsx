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

type UserMenuProps = {
  user: SessionUser;
  /** `full` shows name and email next to the avatar (sidebar); `icon` only the avatar (header). */
  variant?: 'icon' | 'full';
  className?: string;
};

export function UserMenu({ user, variant = 'icon', className }: UserMenuProps) {
  const signOut = useSignOut();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={variant === 'icon' ? 'icon' : 'lg'}
          className={cn(variant === 'full' && 'w-full justify-start', className)}
          aria-label={`Menú de usuario: ${user.name || user.email}`}
        >
          <Avatar className="size-7">
            <AvatarFallback className="text-xs">{initials(user)}</AvatarFallback>
          </Avatar>
          {variant === 'full' && (
            <span className="flex min-w-0 flex-col items-start text-left">
              <span className="truncate text-sm font-medium">{user.name || 'Sin nombre'}</span>
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="flex flex-col">
          <span className="truncate">{user.name || 'Sin nombre'}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
