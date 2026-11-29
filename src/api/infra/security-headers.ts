import { Elysia } from 'elysia';
import { env } from '@/lib/env';

// script-src stays strict: index.html has no inline scripts (theme bootstrap is /theme-init.js).
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  // Recharts, Sonner and Radix set inline style attributes, which nonces cannot cover.
  "style-src 'self' 'unsafe-inline'",
  // Third-party og:image previews; QR codes are data: URLs.
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Headers for every response, redirects included. */
export function baseSecurityHeaders(production: boolean): Record<string, string> {
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    // Only over HTTPS in production: on http://localhost it would pin the dev host to HTTPS.
    ...(production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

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

// onRequest is always global, so the headers are in `set.headers` whatever produces the response.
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
