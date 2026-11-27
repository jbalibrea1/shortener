import {
  Link2Icon,
  type LucideIcon,
  MousePointerClickIcon,
  SigmaIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from 'lucide-react';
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

type Stat = { label: string; value: number; hint?: string; icon?: LucideIcon };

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
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-medium',
          up ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive',
        )}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {formatTrend(trend)}
      </span>
      <span>
        <span className="sr-only">respecto al</span>
        <span aria-hidden="true">vs.</span> periodo anterior
      </span>
    </span>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  className,
  children,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Card size="sm" className={className}>
      <CardHeader className="grid-cols-[1fr_auto]">
        <CardDescription className="font-medium">{label}</CardDescription>
        <span
          className="col-start-2 row-span-2 row-start-1 hidden size-9 items-center sm:flex justify-center rounded-lg bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <Icon className="size-4.5" />
        </span>
        <CardTitle className="col-start-1 text-3xl font-semibold tracking-tight tabular-nums group-data-[size=sm]/card:text-3xl">
          {formatNumber(value)}
        </CardTitle>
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
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard
          label={`Clics en ${data.range.days} días`}
          value={data.totalClicks}
          icon={MousePointerClickIcon}
        >
          <Trend trend={data.trend} />
        </StatCard>
        <StatCard label="Clics totales" value={data.allTimeClicks} icon={SigmaIcon}>
          Desde la creación
        </StatCard>
        {extraStat && (
          <StatCard
            label={extraStat.label}
            value={extraStat.value}
            icon={extraStat.icon ?? Link2Icon}
            className="col-span-2 lg:col-span-1"
          >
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
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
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

function StatCardSkeleton() {
  return (
    <Card size="sm">
      <CardHeader className="grid-cols-[1fr_auto]">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="col-start-2 row-span-2 row-start-1 hidden size-9 rounded-lg sm:block" />
        <Skeleton className="mt-1 h-8 w-20" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-3 w-32" />
      </CardContent>
    </Card>
  );
}

function TopListSkeleton() {
  return (
    <Card size="sm">
      <CardHeader>
        <Skeleton className="h-4 w-24" />
      </CardHeader>
      <CardContent className="gap-1">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-8 w-1/3" />
      </CardContent>
    </Card>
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
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-4 w-40" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-64 w-full rounded-lg" />
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <TopListSkeleton />
        <TopListSkeleton />
        <TopListSkeleton />
      </div>
    </div>
  );
}
