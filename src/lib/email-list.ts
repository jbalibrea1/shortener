// Deliberately loose: it only rejects obvious typos (missing @, spaces). Signing up does NOT prove
// ownership of an address (there is no email verification yet), so ADMIN_EMAILS only promotes
// users whose email is marked verified.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Splits a comma-separated list, trimming and lowercasing entries and dropping empty ones. */
export function parseEmailList(raw: string): string[] {
  const emails = raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  return [...new Set(emails)];
}

/** Entries of `raw` that do not look like an email address. */
export function invalidEmailEntries(raw: string): string[] {
  return parseEmailList(raw).filter((entry) => !EMAIL_PATTERN.test(entry));
}

/** Case-insensitive membership check against an already parsed list. */
export function isListedEmail(email: string, list: ReadonlySet<string>): boolean {
  return list.has(email.trim().toLowerCase());
}
