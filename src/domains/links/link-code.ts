import { customAlphabet } from 'nanoid';
import { RESERVED_PATHS, SHORT_CODE_PATTERN } from '@/lib/reserved-paths';

/** URL-safe alphabet (no escaping needed in a path segment). */
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-';
export const LINK_CODE_LENGTH = 7;

const SHORT_CODE_REGEX = new RegExp(`^${SHORT_CODE_PATTERN}$`);
// Compared case-insensitively so `/Login` can never shadow (or be confused with) an app route.
const RESERVED = new Set<string>(RESERVED_PATHS);

const nanoid = customAlphabet(ALPHABET, LINK_CODE_LENGTH);

export function isReservedPath(segment: string): boolean {
  return RESERVED.has(segment.toLowerCase());
}

/** True if `code` is shaped like a short code and is not a reserved app path. */
export function isValidLinkCode(code: string): boolean {
  return SHORT_CODE_REGEX.test(code) && !isReservedPath(code);
}

/** Random short code that is valid by construction. Uniqueness is enforced by the DB. */
export function generateLinkCode(random: () => string = nanoid): string {
  for (;;) {
    const code = random();
    if (isValidLinkCode(code)) return code;
  }
}
