import { describe, expect, test } from 'bun:test';
import { type RangeSearch, validateRangeSearch } from '@/domains/analytics/analytics-range';

describe('validateRangeSearch', () => {
  test.each<[Record<string, unknown>, RangeSearch]>([
    [{ days: 7 }, { days: 7 }],
    [{ days: 30 }, { days: 30 }],
    [{ days: 90 }, { days: 90 }],
    [{ days: '7' }, { days: 7 }],
    [{ days: '90' }, { days: 90 }],
  ])('%j -> %j', (search, expected) => {
    expect(validateRangeSearch(search)).toEqual(expected);
  });

  test.each<[Record<string, unknown>]>([
    [{}],
    [{ days: 14 }],
    [{ days: '14' }],
    [{ days: 'abc' }],
    [{ days: '' }],
    [{ days: null }],
    [{ days: [7] }],
    [{ days: 7.5 }],
  ])('falls back to the default for %j', (search) => {
    expect(validateRangeSearch(search)).toEqual({});
  });
});
