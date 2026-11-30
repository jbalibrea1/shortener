import { createFileRoute } from '@tanstack/react-router';
import { AppShell } from '@/components/shared/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminUsersPanel } from '@/domains/auth/admin-users-panel';
import { useSessionUser } from '@/domains/auth/auth.queries';
import { requireAdmin } from '@/domains/auth/auth-guards';
import { AdminLinksPanel } from '@/domains/links/admin-links-panel';

const ADMIN_TABS = ['links', 'users'] as const;
type AdminTab = (typeof ADMIN_TABS)[number];

function isAdminTab(value: unknown): value is AdminTab {
  return ADMIN_TABS.some((tab) => tab === value);
}

export const Route = createFileRoute('/admin')({
  validateSearch: (search: Record<string, unknown>): { tab?: AdminTab } =>
    isAdminTab(search.tab) ? { tab: search.tab } : {},
  beforeLoad: async (args) => ({ session: await requireAdmin(args) }),
  head: () => ({
    meta: [{ name: 'robots', content: 'noindex' }, { title: 'Administración · Shortener' }],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { session } = Route.useRouteContext();
  const user = useSessionUser() ?? session.user;
  const tab = Route.useSearch({ select: (search) => search.tab ?? 'links' });
  const navigate = Route.useNavigate();

  return (
    <AppShell user={user}>
      <PageHeader title="Administración" description="Modera enlaces y gestiona usuarios." />
      <Tabs
        value={tab}
        onValueChange={(next) => {
          if (isAdminTab(next)) void navigate({ search: { tab: next }, replace: true });
        }}
        className="gap-4"
      >
        <TabsList>
          <TabsTrigger value="links" className="px-3">
            Enlaces
          </TabsTrigger>
          <TabsTrigger value="users" className="px-3">
            Usuarios
          </TabsTrigger>
        </TabsList>
        <TabsContent value="links">
          <AdminLinksPanel />
        </TabsContent>
        <TabsContent value="users">
          <AdminUsersPanel />
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
