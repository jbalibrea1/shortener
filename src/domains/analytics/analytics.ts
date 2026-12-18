import type { DailyPoint, HourlyPoint, TopBreakdown } from '@/domains/analytics/analytics.schema';
import type { LinkDimension } from '@/domains/analytics/dimensions.shared';

const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC calendar day of `date` as YYYY-MM-DD. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(day: string, delta: number): string {
  return utcDay(new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS));
}

export interface DayRange {
  days: number;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
}

/** The last `days` UTC days ending today, and the same-length window right before. */
export function dayRange(days: number, now: Date = new Date()): DayRange {
  const to = utcDay(now);
  const from = addDays(to, -(days - 1));
  return { days, from, to, previousFrom: addDays(from, -days), previousTo: addDays(from, -1) };
}

/** Zero-filled series for every day of the range (rows outside it are ignored). */
export function fillDailySeries(
  rows: readonly { day: string; clicks: number }[],
  range: Pick<DayRange, 'from' | 'days'>,
  uniqueRows: readonly { day: string; uniqueVisitors: number }[] = [],
): DailyPoint[] {
  const byDay = new Map(rows.map((row) => [row.day, row.clicks]));
  const uniqueByDay = new Map(uniqueRows.map((row) => [row.day, row.uniqueVisitors]));
  return Array.from({ length: range.days }, (_, index) => {
    const day = addDays(range.from, index);
    return {
      day,
      clicks: byDay.get(day) ?? 0,
      uniqueVisitors: uniqueByDay.get(day) ?? 0,
    };
  });
}

/** Zero-filled 24-hour UTC distribution (0..23). */
export function fillHourlySeries(rows: readonly { hour: number; clicks: number }[]): HourlyPoint[] {
  const byHour = new Map(rows.map((row) => [row.hour, row.clicks]));
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    clicks: byHour.get(hour) ?? 0,
  }));
}

export function sumClicksBetween(
  rows: readonly { day: string; clicks: number }[],
  from: string,
  to: string,
): number {
  // YYYY-MM-DD strings compare chronologically.
  return rows.reduce(
    (total, row) => (row.day >= from && row.day <= to ? total + row.clicks : total),
    0,
  );
}

/** Percentage change rounded to one decimal; null when there is no baseline. */
export function computeTrend(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Groups (already ranked and limited) rows by dimension, keeping DB order. */
export function groupTopDimensions(
  rows: readonly { dim: LinkDimension; value: string; clicks: number }[],
): TopBreakdown {
  const top: TopBreakdown = { country: [], browser: [], os: [], device: [], referrer: [] };
  for (const row of rows) top[row.dim].push({ value: row.value, clicks: row.clicks });
  return top;
}
