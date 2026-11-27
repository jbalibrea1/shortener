/**
 * URL rules shared by server and client. No dependencies on purpose: the client imports
 * MAX_URL_LENGTH and UrlRejection from here without pulling ipaddr.js into the bundle. The checks
 * themselves are server-only (url-safety.ts).
 */
export const MAX_URL_LENGTH = 2048;

export const URL_REJECTIONS = [
  'invalid',
  'too_long',
  'protocol',
  'credentials',
  'own_domain',
  'private_address',
  'local_hostname',
] as const;

export type UrlRejection = (typeof URL_REJECTIONS)[number];

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: UrlRejection };

export const URL_REJECTION_MESSAGES: Record<UrlRejection, string> = {
  invalid: 'Enter a valid URL',
  too_long: `URL must be at most ${MAX_URL_LENGTH} characters`,
  protocol: 'Only http and https URLs are allowed',
  credentials: 'URLs with a username or password are not allowed',
  own_domain: 'Links to this site cannot be shortened',
  private_address: 'Links to private or local addresses are not allowed',
  local_hostname: 'Links to local hostnames are not allowed',
};
