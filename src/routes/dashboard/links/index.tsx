import { createFileRoute } from '@tanstack/react-router';
import { PagePlaceholder } from '@/components/shared/page-placeholder';

export const Route = createFileRoute('/dashboard/links/')({
  component: LinksPage,
});

function LinksPage() {
  return (
    <PagePlaceholder
      title="Enlaces"
      description="Tabla paginada de tus enlaces con acciones de copiar, QR, detalle y borrado."
    />
  );
}
