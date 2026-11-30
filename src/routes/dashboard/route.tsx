import { createFileRoute, Outlet } from '@tanstack/react-router';
import { AppShell } from '@/components/shared/app-shell';
import { useSessionUser } from '@/domains/auth/auth.queries';
import { requireSession } from '@/domains/auth/auth-guards';

export const Route = createFileRoute('/dashboard')({
  beforeLoad: async (args) => ({ session: await requireSession(args) }),
  head: () => ({
    meta: [{ name: 'robots', content: 'noindex' }, { title: 'Panel · Shortener' }],
  }),
  component: DashboardLayout,
});

function DashboardLayout() {
  const { session } = Route.useRouteContext();
  // Live value (profile edits update it); the guard's snapshot only covers the first render.
  const user = useSessionUser() ?? session.user;

  return (
    <AppShell user={user}>
      <Outlet />
    </AppShell>
  );
}
