import { queryOptions } from '@tanstack/react-query';
import { type RangeDays, toApiRange } from '@/domains/analytics/analytics-range';
import { ApiError, api } from '@/lib/api-client';

export const analyticsKeys = {
  all: ['analytics'] as const,
  overviewAll: () => [...analyticsKeys.all, 'overview'] as const,
  overview: (days: RangeDays) => [...analyticsKeys.overviewAll(), days] as const,
  link: (code: string) => [...analyticsKeys.all, 'link', code] as const,
  linkRange: (code: string, days: RangeDays) => [...analyticsKeys.link(code), days] as const,
};

async function fetchOverview(days: RangeDays) {
  const { data, error } = await api.api.analytics.overview.get({
    query: { days: toApiRange(days) },
  });
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

async function fetchLinkAnalytics(code: string, days: RangeDays) {
  const { data, error } = await api.api.analytics
    .links({ code })
    .get({ query: { days: toApiRange(days) } });
  if (error) throw new ApiError(error.status, error.value);
  return data;
}

export type Overview = Awaited<ReturnType<typeof fetchOverview>>;
export type LinkAnalytics = Awaited<ReturnType<typeof fetchLinkAnalytics>>;
/** Fields shared by the overview and per-link analytics (what the widgets render). */
export type AnalyticsSummary = Omit<Overview, 'links' | 'topLinks'>;
export type TopBreakdown = AnalyticsSummary['top'];
export type DailyPoint = AnalyticsSummary['series'][number];
export type HourlyPoint = AnalyticsSummary['hourly'][number];
export type TopLinkEntry = Overview['topLinks'][number];

export function overviewQueryOptions(days: RangeDays) {
  return queryOptions({
    queryKey: analyticsKeys.overview(days),
    queryFn: () => fetchOverview(days),
  });
}

export function linkAnalyticsQueryOptions(code: string, days: RangeDays) {
  return queryOptions({
    queryKey: analyticsKeys.linkRange(code, days),
    queryFn: () => fetchLinkAnalytics(code, days),
  });
}
