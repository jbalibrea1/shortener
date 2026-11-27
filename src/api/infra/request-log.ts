import { Elysia } from 'elysia';
import { isTrustedPeer } from '@/lib/client-ip';
import { type Logger, logger } from '@/lib/logger';

export const REQUEST_ID_HEADER = 'x-request-id';

// Bounded charset and length: the id is echoed in a header and written to logs.
const INBOUND_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

interface RequestMeta {
  id: string;
  startedAt: number;
  log: Logger;
}

/**
 * Per-request data keyed by the Request object itself: available from onRequest (before parse
 * and derive) through onError and onAfterResponse, without widening every route's context type.
 */
const requests = new WeakMap<Request, RequestMeta>();

const baseLog = logger.child({ component: 'http' });

/** Inbound id only from a trusted proxy (anyone else could forge log correlation), else new. */
export function pickRequestId(inbound: string | null, fromTrustedProxy: boolean): string {
  if (fromTrustedProxy && inbound && INBOUND_ID_PATTERN.test(inbound)) return inbound;
  return crypto.randomUUID();
}

/** Logger bound to the request id (falls back to the base logger outside a request). */
export function requestLogger(request: Request): Logger {
  return requests.get(request)?.log ?? baseLog;
}

export function requestIdOf(request: Request): string | null {
  return requests.get(request)?.id ?? null;
}

function responseStatus(responseValue: unknown, fallback: number | string | undefined): number {
  if (responseValue instanceof Response) return responseValue.status;
  return typeof fallback === 'number' ? fallback : 200;
}

/**
 * Assigns `x-request-id` (echoed in the response) and writes one structured access log line per
 * request: method, path (never the query string, which may carry tokens), status and duration.
 * /health is skipped (probed every few seconds); redirects log at debug level to keep the hot
 * path's log volume down.
 */
export const requestLog = new Elysia({ name: 'infra.request-log' })
  .onRequest(({ request, server, set }) => {
    const id = pickRequestId(
      request.headers.get(REQUEST_ID_HEADER),
      isTrustedPeer(request, server),
    );
    requests.set(request, {
      id,
      startedAt: performance.now(),
      log: baseLog.child({ requestId: id }),
    });
    set.headers[REQUEST_ID_HEADER] = id;
  })
  .onAfterResponse({ as: 'global' }, ({ request, path, set, responseValue }) => {
    if (path === '/health') return;
    const meta = requests.get(request);
    if (!meta) return;

    const status = responseStatus(responseValue, set.status);
    const fields = {
      method: request.method,
      path,
      status,
      durationMs: Math.round((performance.now() - meta.startedAt) * 10) / 10,
    };
    if (status >= 300 && status < 400) meta.log.debug('request', fields);
    else meta.log.info('request', fields);
  });
