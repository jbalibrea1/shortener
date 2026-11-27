import { and, between, count, desc, eq, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { linkDailyDims, linkDailyStats, links } from '@/db/schema';
import {
  computeTrend,
  type DayRange,
  dayRange,
  fillDailySeries,
  groupTopDimensions,
  sumClicksBetween,
} from '@/domains/analytics/analytics';
import {
  type AnalyticsRange,
  DEFAULT_ANALYTICS_RANGE,
  type LinkAnalyticsResponse,
  type OverviewResponse,
  TOP_LIMIT,
} from '@/domains/analytics/analytics.schema';
import { findOwnedLink } from '@/domains/links/links.api';

/** Either every link of a user (joined through `links`) or a single link. */
type Scope = { userId: string } | { linkId: string };

const sumClicks = (column: typeof linkDailyStats.clicks | typeof linkDailyDims.clicks) =>
  sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);

/** Daily totals for the current and previous windows in one scan. */
async function dailyClicks(scope: Scope, range: DayRange) {
  const days = between(linkDailyStats.day, range.previousFrom, range.to);
  const base = db
    .select({ day: linkDailyStats.day, clicks: sumClicks(linkDailyStats.clicks) })
    .from(linkDailyStats);

  const query =
    'userId' in scope
      ? base
          .innerJoin(links, eq(links.id, linkDailyStats.linkId))
          .where(and(eq(links.userId, scope.userId), days))
      : base.where(and(eq(linkDailyStats.linkId, scope.linkId), days));

  return query.groupBy(linkDailyStats.day);
}

/** Top TOP_LIMIT values per dimension in the current window. */
async function topDimensions(scope: Scope, range: DayRange) {
  const clicks = sumClicks(linkDailyDims.clicks);
  const rank = sql<number>`row_number() over (partition by ${linkDailyDims.dim} order by sum(${linkDailyDims.clicks}) desc, ${linkDailyDims.value})`;
  const days = between(linkDailyDims.day, range.from, range.to);

  const base = db
    .select({
      dim: linkDailyDims.dim,
      value: linkDailyDims.value,
      clicks: clicks.as('clicks'),
      rank: rank.as('rank'),
    })
    .from(linkDailyDims);

  const scoped =
    'userId' in scope
      ? base
          .innerJoin(links, eq(links.id, linkDailyDims.linkId))
          .where(and(eq(links.userId, scope.userId), days))
      : base.where(and(eq(linkDailyDims.linkId, scope.linkId), days));

  const ranked = scoped.groupBy(linkDailyDims.dim, linkDailyDims.value).as('ranked');

  return db
    .select({
      dim: ranked.dim,
      value: ranked.value,
      clicks: sql<number>`${ranked.clicks}`.mapWith(Number),
    })
    .from(ranked)
    .where(lte(ranked.rank, TOP_LIMIT))
    .orderBy(ranked.dim, desc(ranked.clicks));
}

function summarize(
  range: DayRange,
  daily: { day: string; clicks: number }[],
  top: Awaited<ReturnType<typeof topDimensions>>,
) {
  const totalClicks = sumClicksBetween(daily, range.from, range.to);
  const previousClicks = sumClicksBetween(daily, range.previousFrom, range.previousTo);
  return {
    range: { days: range.days, from: range.from, to: range.to },
    totalClicks,
    previousClicks,
    trend: computeTrend(totalClicks, previousClicks),
    series: fillDailySeries(daily, range),
    top: groupTopDimensions(top),
  };
}

export async function getOverview(
  userId: string,
  days: AnalyticsRange = DEFAULT_ANALYTICS_RANGE,
): Promise<OverviewResponse> {
  const range = dayRange(Number(days));
  const scope: Scope = { userId };

  const [daily, top, [totals]] = await Promise.all([
    dailyClicks(scope, range),
    topDimensions(scope, range),
    db
      .select({
        links: count(),
        allTimeClicks: sql<number>`coalesce(sum(${links.totalClicks}), 0)`.mapWith(Number),
      })
      .from(links)
      .where(eq(links.userId, userId)),
  ]);

  return {
    ...summarize(range, daily, top),
    links: totals?.links ?? 0,
    allTimeClicks: totals?.allTimeClicks ?? 0,
  };
}

/** Analytics of one of the user's links; null if it does not exist or belongs to someone else. */
export async function getLinkAnalytics(
  userId: string,
  code: string,
  days: AnalyticsRange = DEFAULT_ANALYTICS_RANGE,
): Promise<LinkAnalyticsResponse | null> {
  const link = await findOwnedLink(userId, code);
  if (!link) return null;

  const range = dayRange(Number(days));
  const scope: Scope = { linkId: link.id };
  const [daily, top] = await Promise.all([dailyClicks(scope, range), topDimensions(scope, range)]);

  return { ...summarize(range, daily, top), code, allTimeClicks: link.totalClicks };
}
