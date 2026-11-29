import { describe, expect, test } from 'bun:test';
import {
  compareStreamIds,
  parseGroups,
  parsePendingSmallest,
  trimConsumedEntries,
  trimFloor,
} from '@/lib/stream-trim';

describe('compareStreamIds', () => {
  test('compares milliseconds, then sequence, numerically', () => {
    expect(compareStreamIds('10-0', '9-5')).toBe(1);
    expect(compareStreamIds('5-2', '5-10')).toBe(-1);
    expect(compareStreamIds('1795995359095-2', '1795995359095-2')).toBe(0);
  });

  test('rejects malformed ids', () => {
    expect(() => compareStreamIds('abc', '1-0')).toThrow();
  });
});

describe('trimFloor', () => {
  test('nothing pending: everything up to the last delivered entry is consumed', () => {
    expect(trimFloor([{ lastDeliveredId: '100-0', smallestPendingId: null }])).toBe('100-0');
  });

  test('pending entries are kept: the floor is the oldest pending one', () => {
    expect(trimFloor([{ lastDeliveredId: '100-0', smallestPendingId: '40-3' }])).toBe('40-3');
  });

  test('a pending id newer than the last delivered one never raises the floor', () => {
    expect(trimFloor([{ lastDeliveredId: '100-0', smallestPendingId: '120-0' }])).toBe('100-0');
  });

  test('several groups: the slowest one decides', () => {
    expect(
      trimFloor([
        { lastDeliveredId: '100-0', smallestPendingId: null },
        { lastDeliveredId: '80-0', smallestPendingId: '60-1' },
      ]),
    ).toBe('60-1');
  });

  test('no groups, a group that never read, or garbage: trim nothing', () => {
    expect(trimFloor([])).toBeNull();
    expect(trimFloor([{ lastDeliveredId: '0-0', smallestPendingId: null }])).toBeNull();
    expect(trimFloor([{ lastDeliveredId: 'x', smallestPendingId: null }])).toBeNull();
    expect(trimFloor([{ lastDeliveredId: '100-0', smallestPendingId: 'y' }])).toBeNull();
  });
});

describe('reply parsing', () => {
  test('XINFO GROUPS as RESP3 maps and RESP2 flat arrays', () => {
    const resp3 = [{ name: 'workers', pending: 3, 'last-delivered-id': '5-2' }];
    const resp2 = [['name', 'workers', 'pending', 3, 'last-delivered-id', '5-2']];
    const expected = [{ name: 'workers', lastDeliveredId: '5-2' }];
    expect(parseGroups(resp3)).toEqual(expected);
    expect(parseGroups(resp2)).toEqual(expected);
    expect(parseGroups([{ name: 'workers' }])).toBeNull();
    expect(parseGroups('nope')).toBeNull();
  });

  test('XPENDING summary', () => {
    expect(parsePendingSmallest([0, null, null, null])).toBeNull();
    expect(parsePendingSmallest([3, '5-0', '5-2', [['c', '3']]])).toBe('5-0');
    expect(parsePendingSmallest([3, null, null, null])).toBeUndefined();
    expect(parsePendingSmallest(null)).toBeUndefined();
  });
});

describe('trimConsumedEntries', () => {
  function fakeClient(replies: Record<string, unknown>) {
    const calls: [string, string[]][] = [];
    return {
      calls,
      send: async (command: string, args: string[]) => {
        calls.push([command, args]);
        return replies[command];
      },
    };
  }

  test('trims below the oldest pending entry, approximately', async () => {
    const client = fakeClient({
      EXISTS: 1,
      XINFO: [{ name: 'workers', 'last-delivered-id': '100-0' }],
      XPENDING: [2, '40-0', '90-0', [['c', '2']]],
      XTRIM: 7,
    });
    expect(await trimConsumedEntries(client, 'clicks')).toBe(7);
    expect(client.calls.at(-1)).toEqual(['XTRIM', ['clicks', 'MINID', '~', '40-0']]);
  });

  test('missing stream or no group: no XTRIM at all', async () => {
    const missing = fakeClient({ EXISTS: 0 });
    expect(await trimConsumedEntries(missing, 'clicks')).toBe(0);
    const noGroup = fakeClient({ EXISTS: 1, XINFO: [] });
    expect(await trimConsumedEntries(noGroup, 'clicks')).toBe(0);
    expect([...missing.calls, ...noGroup.calls].some(([command]) => command === 'XTRIM')).toBe(
      false,
    );
  });
});
