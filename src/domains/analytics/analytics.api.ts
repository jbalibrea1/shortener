import { and, between, count, desc, eq, gte, isNotNull, lt, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { clicks, linkDailyDims, linkDailyStats, links } from '@/db/schema';
import {
  computeTrend,
  type DayRange,
  dayRange,
  fillDailySeries,
  fillHourlySeries,
  groupTopDimensions,
  sumClicksBetween,
} from '@/domains/analytics/analytics';
import {
  type AnalyticsRange,
  DEFAULT_ANALYTICS_RANGE,
  type LinkAnalyticsResponse,
  type OverviewResponse,
  TOP_LIMIT,
  type TopEntry,
  type TopLinkEntry,
} from '@/domains/analytics/analytics.schema';
import { findOwnedLink } from '@/domains/links/links.api';
import { env } from '@/lib/env';

/** Either every link of a user (joined through `links`) or a single link. */
type Scope = { userId: string } | { linkId: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const PUBLIC_BASE_URL = env.PUBLIC_BASE_URL.replace(/\/+$/, '');

const sumClicks = (column: typeof linkDailyStats.clicks | typeof linkDailyDims.clicks) =>
  sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);

function clicksWindow(range: DayRange) {
  const start = new Date(`${range.from}T00:00:00Z`);
  const endExclusive = new Date(Date.parse(`${range.to}T00:00:00Z`) + DAY_MS);
  return and(gte(clicks.ts, start), lt(clicks.ts, endExclusive));
}

function scopeClicksWhere(scope: Scope, range: DayRange) {
  const window = clicksWindow(range);
  return 'userId' in scope
    ? and(eq(links.userId, scope.userId), window)
    : and(eq(clicks.linkId, scope.linkId), window);
}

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
  const clicksCount = sumClicks(linkDailyDims.clicks);
  const rank = sql<number>`row_number() over (partition by ${linkDailyDims.dim} order by sum(${linkDailyDims.clicks}) desc, ${linkDailyDims.value})`;
  const days = between(linkDailyDims.day, range.from, range.to);

  const base = db
    .select({
      dim: linkDailyDims.dim,
      value: linkDailyDims.value,
      clicks: clicksCount.as('clicks'),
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

async function dailyUniqueVisitors(scope: Scope, range: DayRange) {
  const dayExpr = sql<string>`to_char(${clicks.ts} at time zone 'UTC', 'YYYY-MM-DD')`;
  const uniqueExpr = sql<number>`count(distinct ${clicks.visitorHash})`.mapWith(Number);
  const base = db.select({ day: dayExpr, uniqueVisitors: uniqueExpr }).from(clicks);
  const joined = 'userId' in scope ? base.innerJoin(links, eq(links.id, clicks.linkId)) : base;
  return joined.where(scopeClicksWhere(scope, range)).groupBy(dayExpr);
}

async function totalUniqueVisitors(scope: Scope, range: DayRange): Promise<number> {
  const uniqueExpr = sql<number>`count(distinct ${clicks.visitorHash})`.mapWith(Number);
  const base = db.select({ total: uniqueExpr }).from(clicks);
  const joined = 'userId' in scope ? base.innerJoin(links, eq(links.id, clicks.linkId)) : base;
  const [row] = await joined.where(scopeClicksWhere(scope, range));
  return row?.total ?? 0;
}

async function hourlyClicks(scope: Scope, range: DayRange) {
  const hourExpr = sql<number>`extract(hour from ${clicks.ts} at time zone 'UTC')::int`;
  const clicksExpr = count().mapWith(Number);
  const base = db.select({ hour: hourExpr, clicks: clicksExpr }).from(clicks);
  const joined = 'userId' in scope ? base.innerJoin(links, eq(links.id, clicks.linkId)) : base;
  return joined.where(scopeClicksWhere(scope, range)).groupBy(hourExpr);
}

async function topCities(scope: Scope, range: DayRange): Promise<TopEntry[]> {
  const clicksExpr = count().mapWith(Number);
  const base = db.select({ value: clicks.city, clicks: clicksExpr }).from(clicks);
  const joined = 'userId' in scope ? base.innerJoin(links, eq(links.id, clicks.linkId)) : base;
  const rows = await joined
    .where(and(scopeClicksWhere(scope, range), isNotNull(clicks.city), sql`${clicks.city} <> ''`))
    .groupBy(clicks.city)
    .orderBy(desc(clicksExpr), clicks.city)
    .limit(TOP_LIMIT);

  return rows.flatMap((row) => (row.value ? [{ value: row.value, clicks: row.clicks }] : []));
}

async function topLinksInRange(userId: string, range: DayRange): Promise<TopLinkEntry[]> {
  const clicksExpr = sumClicks(linkDailyStats.clicks);
  const rows = await db
    .select({
      code: links.code,
      title: links.title,
      url: links.url,
      clicks: clicksExpr,
    })
    .from(linkDailyStats)
    .innerJoin(links, eq(links.id, linkDailyStats.linkId))
    .where(and(eq(links.userId, userId), between(linkDailyStats.day, range.from, range.to)))
    .groupBy(links.id, links.code, links.title, links.url)
    .orderBy(desc(clicksExpr), desc(links.createdAt))
    .limit(TOP_LIMIT);

  return rows.map((row) => ({
    code: row.code,
    shortUrl: `${PUBLIC_BASE_URL}/${row.code}`,
    title: row.title,
    url: row.url,
    clicks: row.clicks,
  }));
}

function summarize(
  range: DayRange,
  daily: { day: string; clicks: number }[],
  dailyUniques: { day: string; uniqueVisitors: number }[],
  uniqueVisitors: number,
  hourly: { hour: number; clicks: number }[],
  cities: TopEntry[],
  top: Awaited<ReturnType<typeof topDimensions>>,
) {
  const totalClicks = sumClicksBetween(daily, range.from, range.to);
  const previousClicks = sumClicksBetween(daily, range.previousFrom, range.previousTo);
  return {
    range: { days: range.days, from: range.from, to: range.to },
    totalClicks,
    previousClicks,
    trend: computeTrend(totalClicks, previousClicks),
    series: fillDailySeries(daily, range, dailyUniques),
    uniqueVisitors,
    hourly: fillHourlySeries(hourly),
    topCities: cities,
    top: groupTopDimensions(top),
  };
}

export async function getOverview(
  userId: string,
  days: AnalyticsRange = DEFAULT_ANALYTICS_RANGE,
): Promise<OverviewResponse> {
  const range = dayRange(Number(days));
  const scope: Scope = { userId };

  const [daily, dailyUniques, uniqueVisitors, hourly, cities, top, topLinks, [totals]] =
    await Promise.all([
      dailyClicks(scope, range),
      dailyUniqueVisitors(scope, range),
      totalUniqueVisitors(scope, range),
      hourlyClicks(scope, range),
      topCities(scope, range),
      topDimensions(scope, range),
      topLinksInRange(userId, range),
      db
        .select({
          links: count(),
          allTimeClicks: sql<number>`coalesce(sum(${links.totalClicks}), 0)`.mapWith(Number),
        })
        .from(links)
        .where(eq(links.userId, userId)),
    ]);

  return {
    ...summarize(range, daily, dailyUniques, uniqueVisitors, hourly, cities, top),
    links: totals?.links ?? 0,
    allTimeClicks: totals?.allTimeClicks ?? 0,
    topLinks,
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
  const [daily, dailyUniques, uniqueVisitors, hourly, cities, top] = await Promise.all([
    dailyClicks(scope, range),
    dailyUniqueVisitors(scope, range),
    totalUniqueVisitors(scope, range),
    hourlyClicks(scope, range),
    topCities(scope, range),
    topDimensions(scope, range),
  ]);

  return {
    ...summarize(range, daily, dailyUniques, uniqueVisitors, hourly, cities, top),
    code,
    allTimeClicks: link.totalClicks,
  };
}
