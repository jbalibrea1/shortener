import type { AnalyticsRange } from '@/domains/analytics/analytics.schema';

/**
 * Selectable ranges as numbers: that is how they live in the URL (`?days=30`). The API takes
 * them as string literals (AnalyticsRange); TanStack Router would serialize a numeric-looking
 * string as `?days=%2230%22`, so the conversion happens only when calling the API.
 */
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

/** `validateSearch` for analytics pages: unknown or missing values fall back to the default. */
export function validateRangeSearch(search: Record<string, unknown>): RangeSearch {
  const days = typeof search.days === 'string' ? Number(search.days) : search.days;
  return isRangeDays(days) ? { days } : {};
}
