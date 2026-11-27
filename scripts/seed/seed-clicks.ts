/**
 * Synthetic click generator for the dev seed. Produces the same `StreamClick`s the redirect would
 * publish (real User-Agent strings and referrer URLs) and runs them through the worker's own
 * `enrichClick`, so browser/os/device names come from the real bowser parsing and referrers from
 * the real host normalization. Pure and deterministic: the same code and window always yield the
 * same clicks, with stream ids `seed:<code>:<n>` (idempotent with the unique constraint).
 */
import { utcDay } from '@/domains/analytics/analytics';
import type { GeoInfo } from '@/domains/analytics/geo';
import { type EnrichedClick, enrichClick, type StreamClick } from '@/domains/analytics/ingest';
import { parseUserAgent } from '@/domains/analytics/ua';
import { createRng, hashSeed, pickWeighted, type Rng, type Weighted } from './seed-random';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export const SEED_STREAM_PREFIX = 'seed:';

export function seedStreamId(code: string, index: number): string {
  return `${SEED_STREAM_PREFIX}${code}:${index}`;
}

// ---------------------------------------------------------------------------------------------
// Dimension tables
// ---------------------------------------------------------------------------------------------

export interface UserAgentProfile {
  ua: string;
  /** What `parseUserAgent` reports for `ua` (asserted by the unit tests). */
  expected: { browser: string; os: string; device: string };
}

const ua = (
  weight: number,
  value: string,
  browser: string,
  os: string,
  device: string,
): Weighted<UserAgentProfile> => ({
  weight,
  value: { ua: value, expected: { browser, os, device } },
});

export const USER_AGENTS: readonly Weighted<UserAgentProfile>[] = [
  ua(
    30,
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Chrome',
    'Windows',
    'desktop',
  ),
  ua(
    10,
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    'Microsoft Edge',
    'Windows',
    'desktop',
  ),
  ua(
    5,
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    'Firefox',
    'Windows',
    'desktop',
  ),
  ua(
    10,
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Chrome',
    'macOS',
    'desktop',
  ),
  ua(
    7,
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    'Safari',
    'macOS',
    'desktop',
  ),
  ua(
    2,
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
    'Firefox',
    'macOS',
    'desktop',
  ),
  ua(
    3,
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Chrome',
    'Linux',
    'desktop',
  ),
  ua(
    3,
    'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    'Firefox',
    'Linux',
    'desktop',
  ),
  ua(
    14,
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    'Safari',
    'iOS',
    'mobile',
  ),
  ua(
    3,
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    'Chrome',
    'iOS',
    'mobile',
  ),
  ua(
    16,
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    'Chrome',
    'Android',
    'mobile',
  ),
  ua(
    3,
    'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
    'Samsung Internet for Android',
    'Android',
    'mobile',
  ),
  ua(
    1,
    'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
    'Firefox',
    'Android',
    'mobile',
  ),
  ua(
    3,
    'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    'Safari',
    'iOS',
    'tablet',
  ),
];

const country = (weight: number, code: string | null, cities: string[]): Weighted<GeoTemplate> => ({
  weight,
  value: { country: code, cities },
});

interface GeoTemplate {
  country: string | null;
  cities: string[];
}

export const COUNTRIES: readonly Weighted<GeoTemplate>[] = [
  country(22, 'ES', ['Madrid', 'Barcelona', 'Valencia', 'Sevilla', 'Bilbao']),
  country(20, 'US', ['New York', 'San Francisco', 'Austin', 'Seattle', 'Chicago']),
  country(9, 'MX', ['Mexico City', 'Guadalajara', 'Monterrey']),
  country(6, 'AR', ['Buenos Aires', 'Córdoba', 'Rosario']),
  country(7, 'DE', ['Berlin', 'Munich', 'Hamburg']),
  country(6, 'FR', ['Paris', 'Lyon']),
  country(8, 'GB', ['London', 'Manchester']),
  country(4, 'CO', ['Bogotá', 'Medellín']),
  country(3, 'CL', ['Santiago']),
  country(3, 'IT', ['Milan', 'Rome']),
  country(3, 'NL', ['Amsterdam']),
  country(3, 'BR', ['São Paulo']),
  country(3, 'CA', ['Toronto', 'Vancouver']),
  country(2, 'IN', ['Bangalore']),
  country(1, 'JP', ['Tokyo']),
  // No geo-IP match: shows up as "unknown", like real traffic.
  country(2, null, []),
];

/** Full Referer values (null = direct); the worker reduces them to hosts. */
export const REFERRERS: readonly Weighted<string | null>[] = [
  { weight: 34, value: null },
  { weight: 24, value: 'https://www.google.com/' },
  { weight: 10, value: 'https://t.co/' },
  { weight: 8, value: 'https://news.ycombinator.com/item?id=42000000' },
  { weight: 10, value: 'https://www.linkedin.com/feed/' },
  { weight: 11, value: 'https://www.reddit.com/r/programming/' },
  { weight: 3, value: 'https://duckduckgo.com/' },
];

/** Where spike traffic comes from (a post going viral somewhere). */
const SPIKE_SOURCES = [
  'https://news.ycombinator.com/item?id=42000000',
  'https://www.reddit.com/r/programming/',
  'https://t.co/',
] as const;

/** Traffic multiplier of a spike day and the two days after it. */
const SPIKE_TAIL = [8, 3, 1.6] as const;

/** Relative traffic per UTC hour: quiet nights, busy European/American daytime. */
const HOUR_WEIGHTS: readonly number[] = [
  2, 1.5, 1, 1, 1, 1.5, 2, 3, 5, 7, 8, 8, 8, 9, 10, 10, 10, 9, 9, 8, 7, 6, 4, 3,
];

// ---------------------------------------------------------------------------------------------
// Visitors
// ---------------------------------------------------------------------------------------------

export interface Visitor {
  /** IPv6 documentation prefix (2001:db8::/32): never a real address. Never stored either. */
  ip: string;
  geo: GeoInfo;
  ua: string;
}

/** Fixed population shared by all links, so some visitors click several links. */
export function createVisitors(count: number, seed = 0x5eed): Visitor[] {
  const rng = createRng(seed);
  return Array.from({ length: count }, (_, index) => {
    const template = pickWeighted(rng, COUNTRIES);
    const city = template.cities[Math.floor(rng() * template.cities.length)] ?? null;
    return {
      ip: `2001:db8::${(index + 1).toString(16)}`,
      geo: { country: template.country, city },
      ua: pickWeighted(rng, USER_AGENTS).ua,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Time distribution
// ---------------------------------------------------------------------------------------------

export interface DayPlan {
  /** Epoch ms of 00:00 UTC. */
  start: number;
  weight: number;
  /** Referer forced for part of the traffic of a spike day. */
  spikeSource: string | null;
}

/** Saturday/Sunday get less traffic than weekdays. */
export function weekdayFactor(dayStartMs: number): number {
  const weekday = new Date(dayStartMs).getUTCDay();
  if (weekday === 6) return 0.6;
  if (weekday === 0) return 0.5;
  return 1;
}

function startOfUtcDay(ms: number): number {
  return Date.parse(`${utcDay(new Date(ms))}T00:00:00Z`);
}

/**
 * One entry per UTC day touched by [from, to]: weekday pattern, a launch bump that fades over
 * the first weeks and, for links with enough traffic, a couple of spikes with a short tail.
 */
export function planDays(rng: Rng, from: number, to: number, spikes: number): DayPlan[] {
  const days: DayPlan[] = [];
  for (let start = startOfUtcDay(from); start <= to; start += DAY_MS) {
    const age = (start - startOfUtcDay(from)) / DAY_MS;
    const launch = 1 + 2 * Math.exp(-age / 7);
    const noise = 0.75 + rng() * 0.5;
    days.push({ start, weight: weekdayFactor(start) * launch * noise, spikeSource: null });
  }

  // Spikes skip the launch week so they read as separate events on the chart.
  const LAUNCH_DAYS = 5;
  if (days.length <= LAUNCH_DAYS * 2) return days;
  for (let i = 0; i < spikes; i++) {
    const base = LAUNCH_DAYS + Math.floor(rng() * (days.length - LAUNCH_DAYS));
    const source = SPIKE_SOURCES[i % SPIKE_SOURCES.length] ?? null;
    SPIKE_TAIL.forEach((factor, offset) => {
      const day = days[base + offset];
      if (!day) return;
      day.weight *= factor;
      day.spikeSource = source;
    });
  }
  return days;
}

// ---------------------------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------------------------

export interface PlanClicksInput {
  code: string;
  linkId: string;
  count: number;
  /** Window (epoch ms): from the link's creation to now. */
  from: number;
  to: number;
  visitors: readonly Visitor[];
}

const hourItems: readonly Weighted<number>[] = HOUR_WEIGHTS.map((weight, hour) => ({
  value: hour,
  weight,
}));

function pickTimestamp(rng: Rng, day: DayPlan, from: number, to: number): number {
  // A few tries keep the first/last (partial) day realistic; then clamp into the window.
  for (let attempt = 0; attempt < 5; attempt++) {
    const hour = pickWeighted(rng, hourItems);
    const ts = day.start + hour * HOUR_MS + Math.floor(rng() * HOUR_MS);
    if (ts >= from && ts <= to) return ts;
  }
  return Math.min(Math.max(day.start, from), to);
}

/** Stream clicks for one link, ordered by time. */
export function planStreamClicks(input: PlanClicksInput): StreamClick[] {
  const { code, linkId, count, from, to, visitors } = input;
  if (count <= 0 || to < from || visitors.length === 0) return [];

  const rng = createRng(hashSeed(code));
  const spikes = count >= 150 ? 2 : count >= 60 ? 1 : 0;
  const days = planDays(rng, from, to, spikes);
  const dayItems = days.map((day) => ({ value: day, weight: day.weight }));

  const events: StreamClick['event'][] = [];
  for (let i = 0; i < count; i++) {
    const day = pickWeighted(rng, dayItems);
    const visitor = visitors[Math.floor(rng() * visitors.length)] ?? visitors[0];
    if (!visitor) break;
    const referrer =
      day.spikeSource && rng() < 0.7 ? day.spikeSource : pickWeighted(rng, REFERRERS);
    events.push({
      linkId,
      ts: pickTimestamp(rng, day, from, to),
      ip: visitor.ip,
      ua: visitor.ua,
      referrer,
    });
  }

  events.sort((a, b) => a.ts - b.ts);
  return events.map((event, index) => ({ streamId: seedStreamId(code, index + 1), event }));
}

/**
 * Enriches planned clicks with the worker's `enrichClick`: real UA parsing, real referrer
 * normalization and visitor hashes; only geo comes from the synthetic visitor table.
 */
export function enrichSeedClicks(
  planned: readonly StreamClick[],
  visitors: readonly Visitor[],
): EnrichedClick[] {
  const geoByIp = new Map(visitors.map((visitor) => [visitor.ip, visitor.geo]));
  return planned.map((click) =>
    enrichClick(click, {
      geo: (ip) => (ip ? geoByIp.get(ip) : undefined) ?? { country: null, city: null },
      ua: parseUserAgent,
      // Fixed per-day salt: deterministic hashes, unlinkable to any real salt.
      salt: (day) => `seed-salt:${day}`,
    }),
  );
}
