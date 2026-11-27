import { Elysia } from 'elysia';
import { env } from '@/lib/env';

/**
 * - script-src 'self': index.html has no inline scripts (the theme bootstrap is /theme-init.js),
 *   so no hashes or nonces are needed.
 * - style-src 'unsafe-inline': Recharts and the shadcn chart set `style` attributes and inject
 *   <style> elements at runtime (as do Sonner and Radix positioning). Nonces cannot cover style
 *   attributes, so dropping it would break the charts, toasts and popovers. Inline styles cannot
 *   run code; scripts stay strict.
 * - img-src https: + data:: link previews show third-party og:images; QR codes and some icons are
 *   data: URLs.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Cheap headers that apply to every response, redirects included. */
export function baseSecurityHeaders(production: boolean): Record<string, string> {
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    // Only over HTTPS in production: on http://localhost it would pin the dev host to HTTPS.
    ...(production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

/** Headers that only matter for documents (HTML, and JSON that could be framed or sniffed). */
export const DOCUMENT_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

/** A 302 has no body to protect: drop the document-only headers from the response. */
export function stripDocumentSecurityHeaders(headers: Record<string, unknown>): void {
  for (const name of Object.keys(DOCUMENT_SECURITY_HEADERS)) delete headers[name];
}

/**
 * Sets the security headers on every response (API, static assets, SPA shell, errors) from
 * onRequest (always global in Elysia), so they are already in `set.headers` whichever hook or
 * handler produces the response. Elysia merges `set.headers` into returned Response objects too.
 */
export function createSecurityHeaders(production: boolean) {
  const headers: Readonly<Record<string, string>> = {
    ...baseSecurityHeaders(production),
    ...DOCUMENT_SECURITY_HEADERS,
  };
  return new Elysia({ name: 'infra.security-headers', seed: production }).onRequest(({ set }) => {
    Object.assign(set.headers, headers);
  });
}

export const securityHeaders = createSecurityHeaders(env.NODE_ENV === 'production');
