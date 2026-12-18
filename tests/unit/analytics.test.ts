import { describe, expect, test } from 'bun:test';
import {
  computeTrend,
  dayRange,
  fillDailySeries,
  fillHourlySeries,
  groupTopDimensions,
  sumClicksBetween,
} from '@/domains/analytics/analytics';

describe('dayRange', () => {
  test('covers the last N UTC days including today and the window before', () => {
    expect(dayRange(7, new Date('2026-03-02T23:30:00Z'))).toEqual({
      days: 7,
      from: '2026-02-24',
      to: '2026-03-02',
      previousFrom: '2026-02-17',
      previousTo: '2026-02-23',
    });
  });
});

describe('fillDailySeries', () => {
  test('zero-fills missing days in order and ignores out-of-range rows', () => {
    const series = fillDailySeries(
      [
        { day: '2026-11-25', clicks: 4 },
        { day: '2026-11-27', clicks: 1 },
        { day: '2026-11-01', clicks: 99 },
      ],
      { from: '2026-11-25', days: 3 },
      [
        { day: '2026-11-25', uniqueVisitors: 3 },
        { day: '2026-11-27', uniqueVisitors: 1 },
      ],
    );
    expect(series).toEqual([
      { day: '2026-11-25', clicks: 4, uniqueVisitors: 3 },
      { day: '2026-11-26', clicks: 0, uniqueVisitors: 0 },
      { day: '2026-11-27', clicks: 1, uniqueVisitors: 1 },
    ]);
  });
});

describe('fillHourlySeries', () => {
  test('zero-fills all 24 UTC hours in order', () => {
    const hourly = fillHourlySeries([
      { hour: 0, clicks: 2 },
      { hour: 14, clicks: 7 },
      { hour: 23, clicks: 1 },
    ]);
    expect(hourly).toHaveLength(24);
    expect(hourly[0]).toEqual({ hour: 0, clicks: 2 });
    expect(hourly[1]).toEqual({ hour: 1, clicks: 0 });
    expect(hourly[14]).toEqual({ hour: 14, clicks: 7 });
    expect(hourly[23]).toEqual({ hour: 23, clicks: 1 });
  });
});

describe('sumClicksBetween / computeTrend', () => {
  const rows = [
    { day: '2026-11-20', clicks: 10 },
    { day: '2026-11-26', clicks: 5 },
    { day: '2026-11-27', clicks: 10 },
  ];

  test('sums inclusive ranges', () => {
    expect(sumClicksBetween(rows, '2026-11-26', '2026-11-27')).toBe(15);
    expect(sumClicksBetween(rows, '2026-11-19', '2026-11-25')).toBe(10);
  });

  test('trend is a one-decimal percentage, null without a baseline', () => {
    expect(computeTrend(15, 10)).toBe(50);
    expect(computeTrend(1, 3)).toBe(-66.7);
    expect(computeTrend(5, 0)).toBeNull();
  });
});

describe('groupTopDimensions', () => {
  test('groups rows per dimension and keeps every dimension key', () => {
    const top = groupTopDimensions([
      { dim: 'country', value: 'ES', clicks: 3 },
      { dim: 'country', value: 'FR', clicks: 1 },
      { dim: 'referrer', value: 'direct', clicks: 4 },
    ]);
    expect(top).toEqual({
      country: [
        { value: 'ES', clicks: 3 },
        { value: 'FR', clicks: 1 },
      ],
      browser: [],
      os: [],
      device: [],
      referrer: [{ value: 'direct', clicks: 4 }],
    });
  });
});
