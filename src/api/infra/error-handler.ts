import { Elysia, type ValidationError } from 'elysia';
import { logger } from '@/lib/logger';
import { serializeError } from '@/lib/serialize-error';

const log = logger.child({ component: 'error-handler' });

function validationDetails(error: Readonly<ValidationError>): { path: string; message: string }[] {
  // Path and TypeBox message only: `summary` embeds the submitted value, which may be sensitive.
  return error.all.map((issue) => ({
    path: 'path' in issue && typeof issue.path === 'string' ? issue.path : '',
    message:
      'message' in issue && typeof issue.message === 'string' ? issue.message : 'Invalid value',
  }));
}

/** Global error mapping to the `{ error, code }` body. Phase 2 adds request ids. */
export const errorHandler = new Elysia({ name: 'infra.error-handler' }).onError(
  { as: 'global' },
  ({ code, error, status, request, path }) => {
    if (code === 'VALIDATION' && error.type !== 'response') {
      return status(400, {
        error: 'Invalid request',
        code: 'VALIDATION',
        details: validationDetails(error),
      });
    }
    if (code === 'PARSE') return status(400, { error: 'Malformed request body', code: 'PARSE' });
    if (code === 'NOT_FOUND') return status(404, { error: 'Not found', code: 'NOT_FOUND' });

    // Includes response-schema violations: those are server bugs, not client errors. Path only
    // (no query string) and a log-safe error: DB errors would otherwise carry SQL parameters.
    log.error('Unhandled error', {
      method: request.method,
      path,
      code,
      err: serializeError(error),
    });
    return status(500, { error: 'Internal server error', code: 'INTERNAL' });
  },
);
