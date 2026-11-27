import { TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { lazy, type ReactNode, Suspense } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { AnalyticsSummary as AnalyticsSummaryData } from '@/domains/analytics/analytics.queries';
import type { LinkDimension } from '@/domains/analytics/dimensions.shared';
import { TopList } from '@/domains/analytics/top-list';
import { formatDay, formatNumber, formatTrend } from '@/lib/format';
import { cn } from '@/lib/utils';

// Recharts is the heaviest dependency of the app: keep it out of the route chunk too, so the
// metric cards render while the chart code is still downloading.
const ClicksChart = lazy(() => import('@/domains/analytics/clicks-chart'));

const BREAKDOWN_ORDER: LinkDimension[] = ['country', 'referrer', 'browser', 'os', 'device'];

type Stat = { label: string; value: number; hint?: string };

type AnalyticsSummaryProps = {
  data: AnalyticsSummaryData;
  /** Extra metric card (e.g. number of links in the overview). */
  extraStat?: Stat;
  /** True while a new range is loading (previous data is kept on screen). */
  isRefreshing?: boolean;
};

function Trend({ trend }: { trend: number | null }) {
  if (trend === null) return <span>Sin datos del periodo anterior</span>;
  const up = trend >= 0;
  const Icon = up ? TrendingUpIcon : TrendingDownIcon;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-4" aria-hidden="true" />
      <span>
        {formatTrend(trend)} <span className="sr-only">respecto al</span>
        <span aria-hidden="true">vs.</span> periodo anterior
      </span>
    </span>
  );
}

function StatCard({
  label,
  value,
  children,
}: {
  label: string;
  value: number;
  children?: ReactNode;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums">{formatNumber(value)}</CardTitle>
      </CardHeader>
      {children && <CardContent className="text-xs text-muted-foreground">{children}</CardContent>}
    </Card>
  );
}

export function AnalyticsSummary({ data, extraStat, isRefreshing = false }: AnalyticsSummaryProps) {
  const rangeLabel = `${formatDay(data.range.from)} – ${formatDay(data.range.to)}`;

  return (
    <div
      className={cn('flex flex-col gap-4 transition-opacity', isRefreshing && 'opacity-60')}
      aria-busy={isRefreshing}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label={`Clics en ${data.range.days} días`} value={data.totalClicks}>
          <Trend trend={data.trend} />
        </StatCard>
        <StatCard label="Clics totales" value={data.allTimeClicks}>
          Desde la creación
        </StatCard>
        {extraStat && (
          <StatCard label={extraStat.label} value={extraStat.value}>
            {extraStat.hint}
          </StatCard>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Clics por día</h2>
          </CardTitle>
          <CardDescription>{rangeLabel} (UTC)</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <ClicksChart series={data.series} />
          </Suspense>
        </CardContent>
      </Card>

      <section aria-label="Desglose de clics" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {BREAKDOWN_ORDER.map((dimension) => (
          <TopList
            key={dimension}
            dimension={dimension}
            entries={data.top[dimension]}
            totalClicks={data.totalClicks}
          />
        ))}
      </section>
    </div>
  );
}

export function AnalyticsSummarySkeleton() {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-busy="true"
      aria-label="Cargando estadísticas"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-80" />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </div>
  );
}
