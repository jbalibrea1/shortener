import { describe, expect, test } from 'bun:test';
import { invalidEmailEntries, isListedEmail, parseEmailList } from '@/lib/email-list';

describe('parseEmailList', () => {
  test('trims, lowercases, drops empty entries and dedupes', () => {
    expect(parseEmailList(' Admin@Test.local, ,ops@example.com,admin@test.LOCAL,')).toEqual([
      'admin@test.local',
      'ops@example.com',
    ]);
  });

  test('returns an empty list for an empty string', () => {
    expect(parseEmailList('')).toEqual([]);
  });
});

describe('invalidEmailEntries', () => {
  test('flags entries that are not email-shaped', () => {
    expect(invalidEmailEntries('ok@example.com, nope, a b@c.d, x@y')).toEqual([
      'nope',
      'a b@c.d',
      'x@y',
    ]);
  });
});

describe('isListedEmail', () => {
  const list = new Set(parseEmailList('admin@test.local'));

  test.each([
    ['admin@test.local', true],
    ['ADMIN@Test.Local', true],
    ['  admin@test.local ', true],
    ['user1@test.local', false],
    ['admin@test.local.evil.com', false],
  ])('%p -> %p', (email, expected) => {
    expect(isListedEmail(email, list)).toBe(expected);
  });

  test('never matches with an empty list', () => {
    expect(isListedEmail('admin@test.local', new Set())).toBe(false);
  });
});
