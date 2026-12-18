import { DownloadIcon, MinusIcon, TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { lazy, type ReactNode, Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { AnalyticsSummary as AnalyticsSummaryData } from '@/domains/analytics/analytics.queries';
import type { LinkDimension } from '@/domains/analytics/dimensions.shared';
import { downloadAnalyticsCsv } from '@/domains/analytics/export-csv';
import { TopList } from '@/domains/analytics/top-list';
import { formatDay, formatNumber, formatTrend } from '@/lib/format';
import { cn } from '@/lib/utils';

// Recharts is the heaviest dependency of the app: keep it out of the route chunk too, so the
// metric cards render while the chart code is still downloading.
const ClicksChart = lazy(() => import('@/domains/analytics/clicks-chart'));
const HourlyChart = lazy(() => import('@/domains/analytics/hourly-chart'));

const BREAKDOWN_ORDER: LinkDimension[] = ['country', 'referrer', 'browser', 'os', 'device'];

const averageFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

type Stat = { label: string; value: number; hint?: string };

type AnalyticsSummaryProps = {
  data: AnalyticsSummaryData;
  /** Extra metric card (e.g. number of links in the overview). Replaces "Mejor día". */
  extraStat?: Stat;
  /** When set, shows an "Exportar CSV" button on the daily clicks card. */
  exportFilename?: string;
  /** True while a new range is loading (previous data is kept on screen). */
  isRefreshing?: boolean;
};

/** shadcn "section cards": soft gold-to-card gradient in light mode, flat card in dark mode. */
const SECTION_CARDS_CLASS =
  'grid grid-cols-2 gap-3 @xl/main:gap-4 @5xl/main:grid-cols-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card dark:*:data-[slot=card]:bg-card';

function StatCard({
  label,
  value,
  badge,
  headline,
  detail,
}: {
  label: string;
  value: ReactNode;
  badge?: ReactNode;
  headline: ReactNode;
  detail: ReactNode;
}) {
  return (
    // Two per row on phones: tighter padding there so the numbers keep room.
    <Card className="@container/card gap-3 @max-xl/main:[--card-spacing:--spacing(4)] @xl/main:gap-4">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums @[250px]/card:text-3xl">
          {value}
        </CardTitle>
        {badge && <CardAction>{badge}</CardAction>}
      </CardHeader>
      <CardFooter className="flex-col items-start gap-1 text-sm">
        <div className="line-clamp-2 text-xs text-muted-foreground @[250px]/card:line-clamp-1 @[250px]/card:text-sm @[250px]/card:font-medium @[250px]/card:text-foreground">
          {headline}
        </div>
        <div className="hidden text-muted-foreground @[250px]/card:block">{detail}</div>
      </CardFooter>
    </Card>
  );
}

function TrendBadge({ trend }: { trend: number | null }) {
  if (trend === null) return null;
  const Icon = trend > 0 ? TrendingUpIcon : trend < 0 ? TrendingDownIcon : MinusIcon;
  return (
    <Badge variant="outline" className="tabular-nums">
      <Icon aria-hidden="true" />
      <span className="sr-only">Variación respecto al periodo anterior: </span>
      {formatTrend(trend)}
    </Badge>
  );
}

function trendHeadline(trend: number | null): string {
  if (trend === null) return 'Sin datos del periodo anterior';
  if (trend > 0) return 'Al alza frente al periodo anterior';
  if (trend < 0) return 'A la baja frente al periodo anterior';
  return 'Igual que el periodo anterior';
}

export function AnalyticsSummary({
  data,
  extraStat,
  exportFilename,
  isRefreshing = false,
}: AnalyticsSummaryProps) {
  const rangeLabel = `${formatDay(data.range.from)} – ${formatDay(data.range.to)}`;
  const average = data.range.days > 0 ? data.totalClicks / data.range.days : 0;
  const uniqueRate =
    data.totalClicks > 0 ? Math.round((data.uniqueVisitors / data.totalClicks) * 100) : 0;
  const peak = data.series.reduce<(typeof data.series)[number] | null>(
    (best, point) => (point.clicks > (best?.clicks ?? 0) ? point : best),
    null,
  );
  const peakHour = data.hourly.reduce<(typeof data.hourly)[number] | null>(
    (best, point) => (point.clicks > (best?.clicks ?? 0) ? point : best),
    null,
  );

  const totalCard = (
    <StatCard
      label="Clics totales"
      value={formatNumber(data.allTimeClicks)}
      headline="Desde la creación"
      detail="Todos los clics registrados"
    />
  );

  return (
    <div
      className={cn(
        'flex flex-col gap-4 transition-opacity md:gap-6',
        isRefreshing && 'opacity-60',
      )}
      aria-busy={isRefreshing}
    >
      <div className={SECTION_CARDS_CLASS}>
        <StatCard
          label={`Clics en ${data.range.days} días`}
          value={formatNumber(data.totalClicks)}
          badge={<TrendBadge trend={data.trend} />}
          headline={trendHeadline(data.trend)}
          detail={`${averageFormat.format(average)}/día · ${rangeLabel}`}
        />
        <StatCard
          label="Visitantes únicos"
          value={formatNumber(data.uniqueVisitors)}
          badge={
            data.totalClicks > 0 ? (
              <Badge variant="outline" className="tabular-nums">
                {uniqueRate} %
              </Badge>
            ) : undefined
          }
          headline="Visitantes distintos"
          detail={`Últimos ${data.range.days} días`}
        />
        {extraStat ? (
          <>
            {totalCard}
            <StatCard
              label={extraStat.label}
              value={formatNumber(extraStat.value)}
              headline={extraStat.hint ?? extraStat.label}
              detail="Creados con tu cuenta"
            />
          </>
        ) : (
          <>
            <StatCard
              label="Mejor día"
              value={formatNumber(peak?.clicks ?? 0)}
              headline={peak ? formatDay(peak.day, 'long') : 'Sin clics en este periodo'}
              detail="Máximo de clics en un día"
            />
            {totalCard}
          </>
        )}
      </div>

      <Card className="@container/card">
        <CardHeader>
          <CardTitle>
            <h2>Clics por día</h2>
          </CardTitle>
          <CardDescription>
            {rangeLabel} <span className="text-muted-foreground/80">· UTC</span>
          </CardDescription>
          {exportFilename && (
            <CardAction>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => downloadAnalyticsCsv(data, exportFilename)}
              >
                <DownloadIcon aria-hidden="true" data-icon="inline-start" />
                Exportar CSV
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="px-2 sm:px-6">
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
            <ClicksChart series={data.series} />
          </Suspense>
        </CardContent>
      </Card>

      <Card className="@container/card">
        <CardHeader>
          <CardTitle>
            <h2>Actividad por hora</h2>
          </CardTitle>
          <CardDescription>
            {peakHour
              ? `Hora pico: ${String(peakHour.hour).padStart(2, '0')}:00 UTC (${formatNumber(peakHour.clicks)} clics)`
              : 'Sin clics en este periodo'}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-2 sm:px-6">
          <Suspense fallback={<Skeleton className="h-52 w-full rounded-lg" />}>
            <HourlyChart hourly={data.hourly} />
          </Suspense>
        </CardContent>
      </Card>

      <section
        aria-label="Desglose de clics"
        className="grid gap-4 @3xl/main:grid-cols-2 @5xl/main:grid-cols-3"
      >
        {BREAKDOWN_ORDER.map((dimension) => (
          <TopList
            key={dimension}
            dimension={dimension}
            entries={data.top[dimension]}
            totalClicks={data.totalClicks}
          />
        ))}
        <TopList title="Ciudades" entries={data.topCities} totalClicks={data.totalClicks} />
      </section>
    </div>
  );
}

function StatCardSkeleton() {
  return (
    <Card className="gap-4">
      <CardHeader>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-1 h-8 w-20" />
      </CardHeader>
      <CardFooter className="flex-col items-start gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-28" />
      </CardFooter>
    </Card>
  );
}

function TopListSkeleton() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-4 w-24" />
      </CardHeader>
      <CardContent className="gap-2">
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
      className="flex flex-col gap-4 md:gap-6"
      role="status"
      aria-busy="true"
      aria-label="Cargando estadísticas"
    >
      <div className="grid grid-cols-2 gap-3 @xl/main:gap-4 @5xl/main:grid-cols-4">
        <StatCardSkeleton />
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
      <div className="grid gap-4 @3xl/main:grid-cols-2 @5xl/main:grid-cols-3">
        <TopListSkeleton />
        <TopListSkeleton />
        <TopListSkeleton />
      </div>
    </div>
  );
}
