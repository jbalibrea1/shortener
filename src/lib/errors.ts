import { isApiError } from '@/lib/api-client';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The `code` of an `{ error, code }` API error body, if present. */
export function apiErrorCode(error: unknown): string | null {
  if (!isApiError(error) || !isRecord(error.value)) return null;
  return typeof error.value.code === 'string' ? error.value.code : null;
}

const STATUS_MESSAGES: Record<number, string> = {
  401: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
  403: 'No tienes permiso para hacer esto.',
  404: 'No se ha encontrado el recurso.',
  429: 'Demasiadas peticiones. Espera un momento y vuelve a intentarlo.',
};

/** User-facing Spanish message for any error thrown by a query or mutation. */
export function errorMessage(error: unknown, fallback = 'Algo ha salido mal. Inténtalo de nuevo.') {
  if (isApiError(error)) return STATUS_MESSAGES[error.status] ?? fallback;
  // fetch() rejects with a TypeError when the network is down or the server is unreachable.
  if (error instanceof TypeError) return 'No se ha podido conectar con el servidor.';
  return fallback;
}
