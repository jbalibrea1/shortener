import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/shared/page-header';
import { SiteHeader } from '@/components/shared/site-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminUsersPanel } from '@/domains/auth/admin-users-panel';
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
  const tab = Route.useSearch({ select: (search) => search.tab ?? 'links' });
  const navigate = Route.useNavigate();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8">
        <PageHeader title="Administración" description="Modera enlaces y gestiona usuarios." />
        <Tabs
          value={tab}
          onValueChange={(next) => {
            if (isAdminTab(next)) void navigate({ search: { tab: next }, replace: true });
          }}
        >
          <TabsList>
            <TabsTrigger value="links">Enlaces</TabsTrigger>
            <TabsTrigger value="users">Usuarios</TabsTrigger>
          </TabsList>
          <TabsContent value="links" className="pt-4">
            <AdminLinksPanel />
          </TabsContent>
          <TabsContent value="users" className="pt-4">
            <AdminUsersPanel />
          </TabsContent>
        </Tabs>
      </main>
    </>
  );
}
