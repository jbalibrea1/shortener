import { type Static, t } from 'elysia';

/** Selectable ranges, as query-string literals (`?days=30`). */
export const ANALYTICS_RANGES = ['7', '30', '90'] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];
export const DEFAULT_ANALYTICS_RANGE: AnalyticsRange = '30';
export const TOP_LIMIT = 5;

export const AnalyticsQuery = t.Object({
  days: t.Optional(t.UnionEnum(ANALYTICS_RANGES)),
});

export type AnalyticsQuery = Static<typeof AnalyticsQuery>;

export const DailyPoint = t.Object({
  /** UTC day, YYYY-MM-DD */
  day: t.String(),
  clicks: t.Number(),
  uniqueVisitors: t.Number(),
});

export type DailyPoint = Static<typeof DailyPoint>;

export const HourlyPoint = t.Object({
  /** UTC hour, 0..23 */
  hour: t.Number(),
  clicks: t.Number(),
});

export type HourlyPoint = Static<typeof HourlyPoint>;

export const TopEntry = t.Object({ value: t.String(), clicks: t.Number() });

export type TopEntry = Static<typeof TopEntry>;

export const TopLinkEntry = t.Object({
  code: t.String(),
  shortUrl: t.String(),
  title: t.Nullable(t.String()),
  url: t.String(),
  clicks: t.Number(),
});

export type TopLinkEntry = Static<typeof TopLinkEntry>;

/** Keys mirror LINK_DIMENSIONS (dimensions.shared.ts). */
export const TopBreakdown = t.Object({
  country: t.Array(TopEntry),
  browser: t.Array(TopEntry),
  os: t.Array(TopEntry),
  device: t.Array(TopEntry),
  referrer: t.Array(TopEntry),
});

export type TopBreakdown = Static<typeof TopBreakdown>;

const AnalyticsSummaryFields = {
  range: t.Object({
    days: t.Number(),
    /** First UTC day included (YYYY-MM-DD). */
    from: t.String(),
    /** Last UTC day included (today, YYYY-MM-DD). */
    to: t.String(),
  }),
  /** Clicks in the selected range. */
  totalClicks: t.Number(),
  /** Clicks in the same-length range right before it. */
  previousClicks: t.Number(),
  /** % change vs previous range (one decimal); null when the previous range had no clicks. */
  trend: t.Nullable(t.Number()),
  /** One point per day in the range, zero-filled, oldest first. */
  series: t.Array(DailyPoint),
  uniqueVisitors: t.Number(),
  hourly: t.Array(HourlyPoint),
  topCities: t.Array(TopEntry),
  top: TopBreakdown,
  allTimeClicks: t.Number(),
};

export const OverviewResponse = t.Object({
  ...AnalyticsSummaryFields,
  links: t.Number(),
  topLinks: t.Array(TopLinkEntry),
});

export type OverviewResponse = Static<typeof OverviewResponse>;

export const LinkAnalyticsResponse = t.Object({
  ...AnalyticsSummaryFields,
  code: t.String(),
});

export type LinkAnalyticsResponse = Static<typeof LinkAnalyticsResponse>;
