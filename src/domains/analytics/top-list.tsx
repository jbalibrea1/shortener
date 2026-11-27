import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { TopBreakdown } from '@/domains/analytics/analytics.queries';
import { DIMENSION_TITLES, dimensionLabel } from '@/domains/analytics/dimension-labels';
import type { LinkDimension } from '@/domains/analytics/dimensions.shared';
import { formatNumber } from '@/lib/format';

type TopListProps = {
  dimension: LinkDimension;
  entries: TopBreakdown[LinkDimension];
  totalClicks: number;
};

export function TopList({ dimension, entries, totalClicks }: TopListProps) {
  const title = DIMENSION_TITLES[dimension];

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>
          <h3>{title}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
            Sin datos en este periodo.
          </p>
        ) : (
          <ol className="flex flex-col gap-1" aria-label={title}>
            {entries.map((entry) => {
              const share = totalClicks > 0 ? Math.round((entry.clicks / totalClicks) * 100) : 0;
              const label = dimensionLabel(dimension, entry.value);
              return (
                <li
                  key={entry.value}
                  className="relative flex min-h-8 items-center justify-between gap-2 overflow-hidden rounded-md text-sm"
                >
                  {/* Share-of-clicks bar behind the row; width is data, not styling. */}
                  <span
                    className="absolute inset-y-0 left-0 rounded-md bg-primary/12 dark:bg-primary/20"
                    style={{ width: `${Math.max(share, 2)}%` }}
                    aria-hidden="true"
                  />
                  <span className="relative min-w-0 truncate px-2.5" title={label}>
                    {label}
                  </span>
                  <span className="relative flex shrink-0 items-baseline gap-2 px-2.5 tabular-nums">
                    <span className="font-medium">{formatNumber(entry.clicks)}</span>
                    <span
                      className="w-10 text-right text-xs whitespace-nowrap text-muted-foreground"
                      aria-hidden="true"
                    >
                      {share} %
                    </span>
                    <span className="sr-only"> clics ({share} %)</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
