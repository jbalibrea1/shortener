import { Link } from '@tanstack/react-router';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { TopLinkEntry } from '@/domains/analytics/analytics.queries';
import { displayShortUrl, formatNumber } from '@/lib/format';

export function TopLinksCard({
  links,
  totalClicks,
}: {
  links: TopLinkEntry[];
  totalClicks: number;
}) {
  return (
    <Card className="gap-4">
      <CardHeader className="grid-cols-[1fr_auto] items-center">
        <div>
          <CardTitle>
            <h2>Top enlaces del periodo</h2>
          </CardTitle>
          <CardDescription>Tus enlaces con más clics en el rango seleccionado.</CardDescription>
        </div>
        <span className="text-xs text-muted-foreground" aria-hidden="true">
          Clics
        </span>
      </CardHeader>
      <CardContent>
        {links.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-8 text-center text-sm text-muted-foreground">
            Sin clics en este periodo.
          </p>
        ) : (
          <ol className="flex flex-col gap-1.5" aria-label="Top enlaces del periodo">
            {links.map((item) => {
              const share = totalClicks > 0 ? Math.round((item.clicks / totalClicks) * 100) : 0;
              return (
                <li
                  key={item.code}
                  className="relative flex min-h-10 items-center justify-between gap-2 overflow-hidden rounded-md text-sm"
                >
                  <span
                    className="absolute inset-y-0 left-0 rounded-md bg-primary/15"
                    style={{ width: `${Math.max(share, 2)}%` }}
                    aria-hidden="true"
                  />
                  <Link
                    to="/dashboard/links/$code"
                    params={{ code: item.code }}
                    className="relative flex min-w-0 flex-1 items-baseline gap-2 px-2.5 py-1.5 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="shrink-0 font-mono text-xs font-medium">
                      {displayShortUrl(item.shortUrl)}
                    </span>
                    <span className="min-w-0 truncate text-muted-foreground">
                      {item.title ?? item.url}
                    </span>
                  </Link>
                  <span className="relative flex shrink-0 items-baseline gap-2 px-2.5 tabular-nums">
                    <span className="font-medium">{formatNumber(item.clicks)}</span>
                    <span
                      className="w-10 text-right text-xs whitespace-nowrap text-muted-foreground"
                      aria-hidden="true"
                    >
                      {share} %
                    </span>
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
