import { describe, expect, test } from 'bun:test';
import {
  decodeClicksCursor,
  decodeLinkCursor,
  encodeClicksCursor,
  encodeLinkCursor,
} from '@/domains/links/link-cursor';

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

describe('clicks cursor', () => {
  test('round-trips total_clicks and id', () => {
    const cursor = { totalClicks: 42, id: crypto.randomUUID() };
    expect(decodeClicksCursor(encodeClicksCursor(cursor))).toEqual(cursor);
  });

  test.each([
    '',
    'garbage',
    Buffer.from(`x.42.${crypto.randomUUID()}`).toString('base64url'),
    Buffer.from(`c.-1.${crypto.randomUUID()}`).toString('base64url'),
    Buffer.from('c.42.not-a-uuid').toString('base64url'),
  ])('rejects %p', (raw) => {
    expect(decodeClicksCursor(raw)).toBeNull();
  });
});
