import { describe, expect, test } from 'bun:test';
import {
  generateLinkCode,
  isReservedPath,
  isValidLinkCode,
  LINK_CODE_LENGTH,
} from '@/domains/links/link-code';
import { RESERVED_PATHS } from '@/lib/reserved-paths';

describe('generateLinkCode', () => {
  test('produces URL-safe codes of the configured length', () => {
    for (let i = 0; i < 2_000; i++) {
      const code = generateLinkCode();
      expect(code).toHaveLength(LINK_CODE_LENGTH);
      expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(isValidLinkCode(code)).toBe(true);
    }
  });

  test('skips candidates that collide with reserved paths', () => {
    const candidates = ['login', 'Admin', 'dashboard', 'aB3_-xY'];
    const code = generateLinkCode(() => candidates.shift() ?? 'unused');
    expect(code).toBe('aB3_-xY');
  });
});

describe('isValidLinkCode', () => {
  test.each(['abcd', 'aB3_-xY', 'abcdefghijklmnop'])('accepts %s', (code) => {
    expect(isValidLinkCode(code)).toBe(true);
  });

  test.each(['abc', 'abcdefghijklmnopq', 'abc.d', 'abc/d', 'ab cd', 'abç12', ''])(
    'rejects malformed %p',
    (code) => {
      expect(isValidLinkCode(code)).toBe(false);
    },
  );

  test.each(RESERVED_PATHS.filter((path) => path.length >= 4))('rejects reserved %s', (path) => {
    expect(isValidLinkCode(path)).toBe(false);
    expect(isValidLinkCode(path.toUpperCase())).toBe(false);
  });

  test('reserved check is whole-segment and case-insensitive', () => {
    expect(isReservedPath('LOGIN')).toBe(true);
    expect(isReservedPath('loginx')).toBe(false);
  });
});
