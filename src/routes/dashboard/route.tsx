import { createFileRoute, Link, Outlet } from '@tanstack/react-router';
import { BarChart3Icon, Link2Icon, MenuIcon, SettingsIcon, ShieldIcon } from 'lucide-react';
import { useState } from 'react';
import { Logo } from '@/components/shared/logo';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { UserMenu } from '@/components/shared/user-menu';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { isAdmin, type SessionUser, useSessionUser } from '@/domains/auth/auth.queries';
import { requireSession } from '@/domains/auth/auth-guards';

export const Route = createFileRoute('/dashboard')({
  beforeLoad: async (args) => ({ session: await requireSession(args) }),
  head: () => ({
    meta: [{ name: 'robots', content: 'noindex' }, { title: 'Panel · Shortener' }],
  }),
  component: DashboardLayout,
});

const navItems = [
  { to: '/dashboard', label: 'Resumen', icon: BarChart3Icon, exact: true },
  { to: '/dashboard/links', label: 'Enlaces', icon: Link2Icon, exact: false },
  { to: '/dashboard/settings', label: 'Ajustes', icon: SettingsIcon, exact: true },
] as const;

const navLinkClass =
  'flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium data-[status=active]:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 data-[status=active]:[&_svg]:text-sidebar-primary';

function SidebarNav({ user, onNavigate }: { user: SessionUser; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1" aria-label="Panel">
      {navItems.map(({ to, label, icon: Icon, exact }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact }}
          className={navLinkClass}
          onClick={onNavigate}
        >
          <Icon aria-hidden="true" />
          {label}
        </Link>
      ))}
      {isAdmin(user) && (
        <Link to="/admin" className={navLinkClass} onClick={onNavigate}>
          <ShieldIcon aria-hidden="true" />
          Administración
        </Link>
      )}
    </nav>
  );
}

function SidebarFooter({ user }: { user: SessionUser }) {
  return (
    <div className="mt-auto flex items-center gap-1 border-t pt-3 pb-[env(safe-area-inset-bottom)]">
      <UserMenu user={user} variant="full" className="min-w-0 flex-1" />
      <ThemeToggle />
    </div>
  );
}

function DashboardLayout() {
  const { session } = Route.useRouteContext();
  // Live value (profile edits update it); the guard's snapshot only covers the first render.
  const user = useSessionUser() ?? session.user;
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b bg-background/80 px-2 backdrop-blur supports-backdrop-filter:bg-background/70 md:hidden">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Abrir menú">
              <MenuIcon aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="flex w-72 max-w-[85vw] flex-col gap-4 bg-sidebar p-3"
          >
            <SheetHeader className="p-0">
              <SheetTitle>
                <Logo className="px-1" onClick={() => setMobileOpen(false)} />
              </SheetTitle>
              <SheetDescription className="sr-only">Navegación del panel</SheetDescription>
            </SheetHeader>
            <SidebarNav user={user} onNavigate={() => setMobileOpen(false)} />
            <SidebarFooter user={user} />
          </SheetContent>
        </Sheet>
        <Logo />
        <UserMenu user={user} />
      </header>

      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-6 border-r bg-sidebar p-3 md:flex">
        <Logo className="px-1.5" />
        <SidebarNav user={user} />
        <SidebarFooter user={user} />
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 sm:p-6 lg:p-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
