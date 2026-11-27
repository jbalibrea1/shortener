import { Elysia, type ValidationError } from 'elysia';
import { requestLogger } from '@/api/infra/request-log';
import { serializeError } from '@/lib/serialize-error';

function validationDetails(error: Readonly<ValidationError>): { path: string; message: string }[] {
  // Path and TypeBox message only: `summary` embeds the submitted value, which may be sensitive.
  return error.all.map((issue) => ({
    path: 'path' in issue && typeof issue.path === 'string' ? issue.path : '',
    message:
      'message' in issue && typeof issue.message === 'string' ? issue.message : 'Invalid value',
  }));
}

/**
 * Global error mapping to the `{ error, code }` body for every error kind Elysia emits. Internal
 * errors return a generic 500 and are logged with the request id (never the body or query).
 */
export const errorHandler = new Elysia({ name: 'infra.error-handler' }).onError(
  { as: 'global' },
  ({ code, error, status, request, path }) => {
    switch (code) {
      case 'VALIDATION':
        // Response-schema violations are server bugs, not client errors: handled as 500 below.
        if (error.type === 'response') break;
        return status(400, {
          error: 'Invalid request',
          code: 'VALIDATION',
          details: validationDetails(error),
        });
      case 'PARSE':
        return status(400, { error: 'Malformed request body', code: 'PARSE' });
      case 'NOT_FOUND':
        return status(404, { error: 'Not found', code: 'NOT_FOUND' });
      case 'INVALID_COOKIE_SIGNATURE':
        return status(400, { error: 'Invalid cookie', code: 'INVALID_COOKIE' });
      case 'INVALID_FILE_TYPE':
        return status(400, { error: 'Invalid file type', code: 'INVALID_FILE_TYPE' });
      default:
        // A thrown `status(...)` is an intended response, not a failure: send it as is.
        if (typeof code === 'number') return status(code, error.response);
    }

    // UNKNOWN, INTERNAL_SERVER_ERROR and response-schema violations. Path only (no query string)
    // and a log-safe error: DB errors would otherwise carry SQL parameters.
    requestLogger(request).error('Unhandled error', {
      method: request.method,
      path,
      code,
      err: serializeError(error),
    });
    return status(500, { error: 'Internal server error', code: 'INTERNAL' });
  },
);
