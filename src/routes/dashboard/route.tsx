import { createFileRoute, Link, Outlet } from '@tanstack/react-router';
import { BarChart3Icon, Link2Icon, SettingsIcon } from 'lucide-react';
import { ThemeToggle } from '@/components/shared/theme-toggle';

export const Route = createFileRoute('/dashboard')({
  // TODO(phase-1): resolve the Better Auth session here and
  // `throw redirect({ to: '/login', search: { redirect: location.href } })` when signed out.
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: DashboardLayout,
});

const navItems = [
  { to: '/dashboard', label: 'Resumen', icon: BarChart3Icon },
  { to: '/dashboard/links', label: 'Enlaces', icon: Link2Icon },
  { to: '/dashboard/settings', label: 'Ajustes', icon: SettingsIcon },
] as const;

function DashboardLayout() {
  return (
    <div className="flex flex-1">
      <aside className="hidden w-56 shrink-0 flex-col gap-1 border-r bg-sidebar p-3 md:flex">
        <Link to="/" className="mb-4 px-2 font-semibold">
          Shortener
        </Link>
        <nav className="flex flex-col gap-1" aria-label="Panel">
          {navItems.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: true }}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium"
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto">
          <ThemeToggle />
        </div>
      </aside>
      <main className="flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}
