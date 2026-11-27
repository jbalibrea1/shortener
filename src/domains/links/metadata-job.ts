/** Redis list used as a best-effort queue for metadata scraping (LPUSH producer, BRPOP worker). */
export const METADATA_QUEUE = 'jobs:metadata';

export interface MetadataJob {
  linkId: string;
  url: string;
}

export function encodeMetadataJob(job: MetadataJob): string {
  return JSON.stringify(job);
}

export function decodeMetadataJob(raw: string): MetadataJob | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'linkId' in parsed &&
      'url' in parsed &&
      typeof parsed.linkId === 'string' &&
      typeof parsed.url === 'string'
    ) {
      return { linkId: parsed.linkId, url: parsed.url };
    }
  } catch {
    // Malformed payloads are dropped.
  }
  return null;
}
