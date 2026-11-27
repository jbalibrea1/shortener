import { describe, expect, test } from 'bun:test';
import { decodeLinkCursor, encodeLinkCursor } from '@/domains/links/link-cursor';

describe('link cursor', () => {
  test('round-trips created_at and id', () => {
    const cursor = { createdAt: new Date('2026-11-27T10:11:12.345Z'), id: crypto.randomUUID() };
    expect(decodeLinkCursor(encodeLinkCursor(cursor))).toEqual(cursor);
  });

  test.each(['', 'garbage', Buffer.from('123.not-a-uuid').toString('base64url')])(
    'rejects %p',
    (raw) => {
      expect(decodeLinkCursor(raw)).toBeNull();
    },
  );
});
