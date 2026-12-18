import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import type { DailyPoint } from '@/domains/analytics/analytics.queries';
import { formatCompactNumber, formatDay } from '@/lib/format';

const chartConfig = {
  clicks: { label: 'Clics', color: 'var(--chart-1)' },
  uniqueVisitors: { label: 'Visitantes únicos', color: 'var(--chart-2)' },
} satisfies ChartConfig;

/** Daily clicks area chart. Default export: loaded with React.lazy so Recharts is its own chunk. */
export default function ClicksChart({ series }: { series: DailyPoint[] }) {
  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
      <AreaChart data={series} margin={{ left: 0, right: 8, top: 8 }} accessibilityLayer>
        <defs>
          <linearGradient id="fill-clicks" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-clicks)" stopOpacity={0.3} />
            <stop offset="95%" stopColor="var(--color-clicks)" stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id="fill-unique" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-uniqueVisitors)" stopOpacity={0.25} />
            <stop offset="95%" stopColor="var(--color-uniqueVisitors)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="day"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={(day: string) => formatDay(day)}
        />
        <YAxis
          width={40}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          tickFormatter={(value: number) => formatCompactNumber(value)}
        />
        <ChartTooltip
          cursor={{ stroke: 'var(--border)' }}
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(label) =>
                typeof label === 'string' ? formatDay(label, 'long') : label
              }
            />
          }
        />
        <Area
          dataKey="clicks"
          type="monotone"
          fill="url(#fill-clicks)"
          stroke="var(--color-clicks)"
          strokeWidth={2}
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--background)' }}
        />
        <Area
          dataKey="uniqueVisitors"
          type="monotone"
          fill="url(#fill-unique)"
          stroke="var(--color-uniqueVisitors)"
          strokeWidth={2}
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--background)' }}
        />
      </AreaChart>
    </ChartContainer>
  );
}
