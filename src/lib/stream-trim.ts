import type { RedisClient } from 'bun';

// XACK does not delete entries: without trimming, consumed clicks would pile up until MAXLEN.

interface GroupState {
  lastDeliveredId: string;
  smallestPendingId: string | null;
}

function parseId(id: string): [bigint, bigint] | null {
  const match = /^(\d+)-(\d+)$/.exec(id);
  if (!match?.[1] || !match[2]) return null;
  return [BigInt(match[1]), BigInt(match[2])];
}

export function compareStreamIds(a: string, b: string): number {
  const left = parseId(a);
  const right = parseId(b);
  if (!left || !right) throw new Error(`Invalid stream id: ${!left ? a : b}`);
  if (left[0] !== right[0]) return left[0] < right[0] ? -1 : 1;
  if (left[1] !== right[1]) return left[1] < right[1] ? -1 : 1;
  return 0;
}

// Lowest id to keep (MINID keeps ids >= it): per group min(oldest pending, last delivered), then
// the minimum across groups. Null means trim nothing.
export function trimFloor(groups: readonly GroupState[]): string | null {
  let floor: string | null = null;
  for (const group of groups) {
    if (!parseId(group.lastDeliveredId)) return null;
    if (group.lastDeliveredId === '0-0') return null;
    let groupFloor = group.lastDeliveredId;
    if (group.smallestPendingId) {
      if (!parseId(group.smallestPendingId)) return null;
      if (compareStreamIds(group.smallestPendingId, groupFloor) < 0)
        groupFloor = group.smallestPendingId;
    }
    if (floor === null || compareStreamIds(groupFloor, floor) < 0) floor = groupFloor;
  }
  return floor;
}

function field(entry: unknown, key: string): unknown {
  if (Array.isArray(entry)) {
    const index = entry.findIndex((value, position) => position % 2 === 0 && value === key);
    return index >= 0 ? entry[index + 1] : undefined;
  }
  if (typeof entry === 'object' && entry !== null)
    return Object.entries(entry).find(([name]) => name === key)?.[1];
  return undefined;
}

/** XINFO GROUPS reply (RESP3 maps or RESP2 flat arrays) -> name and last-delivered-id. */
export function parseGroups(reply: unknown): { name: string; lastDeliveredId: string }[] | null {
  if (!Array.isArray(reply)) return null;
  const groups: { name: string; lastDeliveredId: string }[] = [];
  for (const entry of reply) {
    const name = field(entry, 'name');
    const lastDeliveredId = field(entry, 'last-delivered-id');
    if (typeof name !== 'string' || typeof lastDeliveredId !== 'string') return null;
    groups.push({ name, lastDeliveredId });
  }
  return groups;
}

/** XPENDING summary reply `[count, smallest, greatest, consumers]` -> smallest pending id. */
export function parsePendingSmallest(reply: unknown): string | null | undefined {
  if (!Array.isArray(reply)) return undefined;
  const summary: unknown[] = reply;
  const [count, smallest] = summary;
  if (Number(count) === 0) return null;
  return typeof smallest === 'string' ? smallest : undefined;
}

/** Drops entries every group has already consumed and acked; returns how many were removed. */
export async function trimConsumedEntries(
  client: Pick<RedisClient, 'send'>,
  stream: string,
): Promise<number> {
  if (Number(await client.send('EXISTS', [stream])) === 0) return 0;
  // Groups first, pending second: anything delivered in between is newer than the floor read here.
  const groups = parseGroups(await client.send('XINFO', ['GROUPS', stream]));
  if (!groups || groups.length === 0) return 0;

  const states: GroupState[] = [];
  for (const group of groups) {
    const smallest = parsePendingSmallest(await client.send('XPENDING', [stream, group.name]));
    if (smallest === undefined) return 0;
    states.push({ lastDeliveredId: group.lastDeliveredId, smallestPendingId: smallest });
  }

  const floor = trimFloor(states);
  if (!floor) return 0;
  return Number(await client.send('XTRIM', [stream, 'MINID', '~', floor])) || 0;
}
