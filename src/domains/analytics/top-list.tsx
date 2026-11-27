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
          <p className="text-sm text-muted-foreground">Sin datos en este periodo.</p>
        ) : (
          <ol className="flex flex-col gap-2" aria-label={title}>
            {entries.map((entry) => {
              const share = totalClicks > 0 ? Math.round((entry.clicks / totalClicks) * 100) : 0;
              const label = dimensionLabel(dimension, entry.value);
              return (
                <li
                  key={entry.value}
                  className="relative flex items-center justify-between gap-2 text-sm"
                >
                  {/* Share-of-clicks bar behind the row; width is data, not styling. */}
                  <span
                    className="absolute inset-y-0 left-0 rounded-sm bg-muted"
                    style={{ width: `${share}%` }}
                    aria-hidden="true"
                  />
                  <span className="relative truncate px-2 py-1" title={label}>
                    {label}
                  </span>
                  <span className="relative px-2 tabular-nums text-muted-foreground">
                    {formatNumber(entry.clicks)}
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
