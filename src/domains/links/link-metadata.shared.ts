/**
 * The worker fills a link's title/description/image a few seconds after it is created. The UI
 * polls (and shows a placeholder) only during this window: some pages have no <title> at all, so
 * metadata may legitimately never arrive and we must not wait for it forever.
 */
export const METADATA_WAIT_MS = 60_000;

/** Poll fast right after creation (the scrape usually lands here), then back off. */
const FAST_POLL_MS = 2_000;
const SLOW_POLL_MS = 5_000;
const FAST_PHASE_MS = 15_000;

type MetadataFields = { title: string | null; createdAt: string };

/** Age of the link in ms, or null if `createdAt` is not a valid date. */
function ageMs(link: MetadataFields, now: number): number | null {
  const createdAt = Date.parse(link.createdAt);
  return Number.isNaN(createdAt) ? null : now - createdAt;
}

/**
 * Whether the link is recent enough that its metadata may still be on its way. A negative age
 * (server clock ahead of the browser's) is tolerated up to the same window.
 */
export function isAwaitingMetadata(link: MetadataFields, now: number): boolean {
  if (link.title !== null) return false;
  const age = ageMs(link, now);
  return age !== null && Math.abs(age) < METADATA_WAIT_MS;
}

/** Epoch ms after which a link without a title stops being considered "awaiting metadata". */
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
