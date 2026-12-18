import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import type { HourlyPoint } from '@/domains/analytics/analytics.queries';
import { formatCompactNumber } from '@/lib/format';

const chartConfig = {
  clicks: { label: 'Clics', color: 'var(--chart-1)' },
} satisfies ChartConfig;

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}h`;
}

/** UTC hourly clicks bar chart. Default export: loaded with React.lazy. */
export default function HourlyChart({ hourly }: { hourly: HourlyPoint[] }) {
  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-52 w-full">
      <BarChart data={hourly} margin={{ left: 0, right: 8, top: 8 }} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="hour"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          interval={2}
          tickFormatter={(hour: number) => formatHour(hour)}
        />
        <YAxis
          width={36}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          tickFormatter={(value: number) => formatCompactNumber(value)}
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
          content={
            <ChartTooltipContent
              labelFormatter={(label) =>
                typeof label === 'number' || typeof label === 'string'
                  ? `${String(label).padStart(2, '0')}:00 UTC`
                  : label
              }
            />
          }
        />
        <Bar dataKey="clicks" fill="var(--color-clicks)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}
