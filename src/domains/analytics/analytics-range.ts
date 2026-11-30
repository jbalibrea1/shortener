import type { AnalyticsRange } from '@/domains/analytics/analytics.schema';

// Numbers in the URL: TanStack Router would serialize a numeric string as `?days=%2230%22`, so
// the conversion to the API's string literals happens only when calling the API.
export const RANGE_DAYS = [7, 30, 90] as const;
export type RangeDays = (typeof RANGE_DAYS)[number];
export const DEFAULT_RANGE_DAYS: RangeDays = 30;

export const RANGE_LABELS: Record<RangeDays, string> = {
  7: 'Últimos 7 días',
  30: 'Últimos 30 días',
  90: 'Últimos 90 días',
};

export function isRangeDays(value: unknown): value is RangeDays {
  return RANGE_DAYS.some((option) => option === value);
}

/** Typed by the server's AnalyticsRange: a range the API does not accept fails to compile. */
export function toApiRange(days: RangeDays): AnalyticsRange {
  return `${days}`;
}

export interface RangeSearch {
  days?: RangeDays;
}

export function validateRangeSearch(search: Record<string, unknown>): RangeSearch {
  const days = typeof search.days === 'string' ? Number(search.days) : search.days;
  return isRangeDays(days) ? { days } : {};
}
