import { describe, expect, test } from 'bun:test';
import {
  isAwaitingMetadata,
  METADATA_WAIT_MS,
  metadataDeadline,
  metadataPollInterval,
  shouldPollForMetadata,
} from '@/domains/links/link-metadata.shared';

const NOW = Date.parse('2026-11-28T12:00:00.000Z');

function link(ageMs: number, title: string | null = null) {
  return { title, createdAt: new Date(NOW - ageMs).toISOString() };
}

describe('metadataStatus', () => {
  test('a finished scrape stops the wait even without a title', () => {
    const fresh = link(3_000);
    expect(isAwaitingMetadata({ ...fresh, metadataStatus: null }, NOW)).toBe(true);
    for (const metadataStatus of ['ok', 'none', 'blocked'] as const) {
      expect(isAwaitingMetadata({ ...fresh, metadataStatus }, NOW)).toBe(false);
      expect(shouldPollForMetadata([{ ...fresh, metadataStatus }], NOW)).toBe(false);
    }
  });
});

describe('shouldPollForMetadata', () => {
  test('polls while a recent link has no title', () => {
    expect(shouldPollForMetadata([link(5_000, 'Old'), link(3_000)], NOW)).toBe(true);
  });

  test('stops once every recent link has a title', () => {
    expect(shouldPollForMetadata([link(3_000, 'TanStack Router'), link(1_000, 'Docs')], NOW)).toBe(
      false,
    );
  });

  test('gives up on links older than the wait window (metadata may never come)', () => {
    expect(shouldPollForMetadata([link(METADATA_WAIT_MS), link(METADATA_WAIT_MS + 1)], NOW)).toBe(
      false,
    );
  });

  test('tolerates a server clock slightly ahead of the browser', () => {
    expect(shouldPollForMetadata([link(-2_000)], NOW)).toBe(true);
  });

  test('ignores invalid dates and empty lists', () => {
    expect(shouldPollForMetadata([{ title: null, createdAt: 'not-a-date' }], NOW)).toBe(false);
    expect(shouldPollForMetadata([], NOW)).toBe(false);
  });
});

describe('metadataPollInterval', () => {
  test('polls fast right after creation, then backs off', () => {
    expect(metadataPollInterval([link(1_000)], NOW)).toBe(2_000);
    expect(metadataPollInterval([link(30_000)], NOW)).toBe(5_000);
  });

  test('uses the youngest pending link', () => {
    expect(metadataPollInterval([link(40_000), link(1_000), link(500, 'Has title')], NOW)).toBe(
      2_000,
    );
  });

  test('returns false when nothing is pending', () => {
    expect(metadataPollInterval([link(1_000, 'Title'), link(120_000)], NOW)).toBe(false);
  });
});

describe('isAwaitingMetadata / metadataDeadline', () => {
  test('a link with a title is never awaiting', () => {
    expect(isAwaitingMetadata(link(0, 'Title'), NOW)).toBe(false);
  });

  test('deadline is createdAt plus the wait window', () => {
    const recent = link(10_000);
    expect(metadataDeadline(recent)).toBe(NOW - 10_000 + METADATA_WAIT_MS);
    expect(metadataDeadline({ title: null, createdAt: 'nope' })).toBeNull();
  });
});
