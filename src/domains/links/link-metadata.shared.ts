// Last scrape outcome (null = pending): 'blocked' is an anti-bot wall or 401/403.
export const METADATA_STATUSES = ['ok', 'none', 'blocked'] as const;
export type MetadataStatus = (typeof METADATA_STATUSES)[number];

// The UI polls only during this window after creation: some pages have no <title>, so metadata
// may legitimately never arrive.
export const METADATA_WAIT_MS = 60_000;

/** Poll fast right after creation (the scrape usually lands here), then back off. */
const FAST_POLL_MS = 2_000;
const SLOW_POLL_MS = 5_000;
const FAST_PHASE_MS = 15_000;

type MetadataFields = {
  title: string | null;
  createdAt: string;
  metadataStatus?: MetadataStatus | null;
};

function ageMs(link: MetadataFields, now: number): number | null {
  const createdAt = Date.parse(link.createdAt);
  return Number.isNaN(createdAt) ? null : now - createdAt;
}

// A negative age (server clock ahead of the browser's) is tolerated up to the same window.
export function isAwaitingMetadata(link: MetadataFields, now: number): boolean {
  if (link.title !== null || (link.metadataStatus ?? null) !== null) return false;
  const age = ageMs(link, now);
  return age !== null && Math.abs(age) < METADATA_WAIT_MS;
}

export function metadataDeadline(link: MetadataFields): number | null {
  const createdAt = Date.parse(link.createdAt);
  return Number.isNaN(createdAt) ? null : createdAt + METADATA_WAIT_MS;
}

export function shouldPollForMetadata(items: readonly MetadataFields[], now: number): boolean {
  return items.some((link) => isAwaitingMetadata(link, now));
}

/** `refetchInterval` value: ms until the next poll, or false when nothing is pending. */
export function metadataPollInterval(
  items: readonly MetadataFields[],
  now: number,
): number | false {
  const pendingAges = items.flatMap((link) => {
    const age = ageMs(link, now);
    return isAwaitingMetadata(link, now) && age !== null ? [age] : [];
  });
  if (pendingAges.length === 0) return false;
  return Math.min(...pendingAges) < FAST_PHASE_MS ? FAST_POLL_MS : SLOW_POLL_MS;
}
