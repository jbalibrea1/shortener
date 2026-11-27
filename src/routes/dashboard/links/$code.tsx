import { createFileRoute } from '@tanstack/react-router';
import { PagePlaceholder } from '@/components/shared/page-placeholder';

export const Route = createFileRoute('/dashboard/links/$code')({
  component: LinkDetailPage,
});

function LinkDetailPage() {
  const { code } = Route.useParams();

  return (
    <PagePlaceholder
      title={`Enlace /${code}`}
      description="Analítica de este enlace: serie diaria y desglose por país, navegador y referrer."
    />
  );
}
