/**
 * Header the server sets (overwriting any client value) before handing requests to Better Auth,
 * so its rate limiter keys on the real socket address instead of a spoofable X-Forwarded-For.
 */
export const CLIENT_IP_HEADER = 'x-shortener-client-ip';

/** Structural slice of Bun's `Server` (null when driven via `app.handle` in tests). */
interface RequestIpSource {
  requestIP(request: Request): { address: string } | null;
}

/**
 * Client IP for rate limiting and click analytics.
 *
 * TODO(phase-2): behind the reverse proxy this is the proxy address. Read X-Forwarded-For only
 * from the trusted hop (TRUSTED_PROXY) here, and nowhere else.
 */
export function getClientIp(
  request: Request,
  server: RequestIpSource | null | undefined,
): string | null {
  return server?.requestIP(request)?.address ?? null;
}

/** Copy of `request` whose CLIENT_IP_HEADER holds the server-observed IP (or nothing). */
export function withClientIpHeader(request: Request, ip: string | null): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return new Request(request, { headers });
}
