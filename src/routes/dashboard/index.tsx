import { createFileRoute } from '@tanstack/react-router';
import { PagePlaceholder } from '@/components/shared/page-placeholder';

export const Route = createFileRoute('/dashboard/')({
  component: DashboardOverviewPage,
});

function DashboardOverviewPage() {
  return (
    <PagePlaceholder
      title="Resumen"
      description="Métricas de tus enlaces: clics, tendencia y top de países, navegadores y referrers."
    />
  );
}
