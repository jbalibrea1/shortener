import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRightIcon, Link2Icon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { QueryError } from '@/components/shared/query-error';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { overviewQueryOptions } from '@/domains/analytics/analytics.queries';
import { DEFAULT_RANGE_DAYS, validateRangeSearch } from '@/domains/analytics/analytics-range';
import { AnalyticsSummary, AnalyticsSummarySkeleton } from '@/domains/analytics/analytics-summary';
import { RangeSelect } from '@/domains/analytics/range-select';
import { TopLinksCard } from '@/domains/analytics/top-links-card';
import { CreateLinkDialog } from '@/domains/links/create-link-dialog';

export const Route = createFileRoute('/dashboard/')({
  validateSearch: validateRangeSearch,
  loaderDeps: ({ search }) => ({ days: search.days ?? DEFAULT_RANGE_DAYS }),
  // Start the request in parallel with the route chunk download instead of after it.
  loader: ({ context, deps }) => {
    void context.queryClient.prefetchQuery(overviewQueryOptions(deps.days));
  },
  component: DashboardOverviewPage,
});

function DashboardOverviewPage() {
  const days = Route.useSearch({ select: (search) => search.days ?? DEFAULT_RANGE_DAYS });
  const navigate = Route.useNavigate();
  const overview = useQuery({ ...overviewQueryOptions(days), placeholderData: keepPreviousData });
  const [createOpen, setCreateOpen] = useState(false);

  const hasNoLinks = overview.data?.links === 0;

  return (
    <>
      <PageHeader
        title="Resumen"
        description="Clics de todos tus enlaces."
        actions={
          !hasNoLinks && (
            <div className="flex flex-wrap items-center gap-2">
              <RangeSelect
                value={days}
                onChange={(next) => void navigate({ search: { days: next }, replace: true })}
              />
              <Button onClick={() => setCreateOpen(true)}>
                <PlusIcon aria-hidden="true" data-icon="inline-start" />
                Nuevo enlace
              </Button>
            </div>
          )
        }
      />
      {overview.isPending ? (
        <AnalyticsSummarySkeleton />
      ) : overview.isError ? (
        <QueryError error={overview.error} onRetry={() => void overview.refetch()} />
      ) : hasNoLinks ? (
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Link2Icon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Aún no tienes enlaces</EmptyTitle>
            <EmptyDescription>
              Crea tu primer enlace corto y aquí verás sus clics, países y navegadores.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setCreateOpen(true)}>
              <PlusIcon aria-hidden="true" data-icon="inline-start" />
              Crear mi primer enlace
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <AnalyticsSummary
            data={overview.data}
            isRefreshing={overview.isPlaceholderData}
            exportFilename={`resumen-${days}d.csv`}
            extraStat={{ label: 'Enlaces', value: overview.data.links, hint: 'Enlaces activos' }}
          />
          <TopLinksCard links={overview.data.topLinks} totalClicks={overview.data.totalClicks} />
          <div className="flex justify-center sm:justify-end">
            <Button variant="outline" asChild>
              <Link to="/dashboard/links">
                Ver todos los enlaces
                <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
              </Link>
            </Button>
          </div>
        </>
      )}
      <CreateLinkDialog open={createOpen} onOpenChange={setCreateOpen} hideTrigger />
    </>
  );
}
