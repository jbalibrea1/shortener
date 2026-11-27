import { createFileRoute } from '@tanstack/react-router';
import { PagePlaceholder } from '@/components/shared/page-placeholder';
import { SiteHeader } from '@/components/shared/site-header';

export const Route = createFileRoute('/admin')({
  // TODO(phase-1): require a session with role 'admin' in beforeLoad.
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: AdminPage,
});

function AdminPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <PagePlaceholder
          title="Administración"
          description="Gestión de todos los enlaces y usuarios: búsqueda, borrado, bans y roles."
        />
      </main>
    </>
  );
}
