/** Error shape returned by Better Auth's client (`{ data, error }`). */
export interface AuthErrorBody {
  code?: string;
  message?: string;
  status: number;
  statusText: string;
}

/** Thrown by auth query/mutation functions so TanStack Query treats Better Auth failures as errors. */
export class AuthClientError extends Error {
  override readonly name = 'AuthClientError';
  readonly status: number;
  readonly code: string | null;

  constructor(body: AuthErrorBody) {
    super(body.message ?? body.statusText);
    this.status = body.status;
    this.code = body.code ?? null;
  }
}

type AuthResult<T> = { data: T; error: null } | { data: null; error: AuthErrorBody };

/** Unwraps a Better Auth client result, throwing `AuthClientError` on failure. */
export function unwrapAuth<T>(result: AuthResult<T>): T {
  if (result.error) throw new AuthClientError(result.error);
  return result.data;
}

const CODE_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Email o contraseña incorrectos.',
  INVALID_EMAIL: 'El email no es válido.',
  INVALID_PASSWORD: 'La contraseña no es correcta.',
  PASSWORD_TOO_SHORT: 'La contraseña es demasiado corta.',
  PASSWORD_TOO_LONG: 'La contraseña es demasiado larga.',
  USER_ALREADY_EXISTS: 'Ya existe una cuenta con ese email.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Ya existe una cuenta con ese email.',
  BANNED_USER: 'Tu cuenta está bloqueada. Contacta con el administrador.',
  LAST_ADMIN: 'No se puede degradar, bloquear ni eliminar al último administrador.',
  YOU_CANNOT_BAN_YOURSELF: 'No puedes bloquearte a ti mismo.',
  YOU_CANNOT_REMOVE_YOURSELF: 'No puedes eliminar tu propia cuenta desde aquí.',
  SESSION_EXPIRED: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
  FRESH_SESSION_REQUIRED: 'Por seguridad, vuelve a iniciar sesión antes de borrar tu cuenta.',
};

export function authErrorCode(error: unknown): string | null {
  if (error instanceof AuthClientError) return error.code;
  return null;
}

/** Spanish message for a Better Auth error; `fallback` when the code is not mapped. */
export function authErrorMessage(
  error: unknown,
  fallback = 'Algo ha salido mal. Inténtalo de nuevo.',
) {
  if (!(error instanceof AuthClientError)) {
    if (error instanceof TypeError) return 'No se ha podido conectar con el servidor.';
    return fallback;
  }
  if (error.code && CODE_MESSAGES[error.code]) return CODE_MESSAGES[error.code] ?? fallback;
  if (error.status === 429) return 'Demasiados intentos. Espera un momento y vuelve a intentarlo.';
  if (error.status === 401) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.';
  if (error.status === 403) return 'No tienes permiso para hacer esto.';
  return fallback;
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: 'Has cancelado el inicio de sesión.',
  account_not_linked: 'Ya existe una cuenta con ese email. Inicia sesión con tu contraseña.',
  banned: 'Tu cuenta está bloqueada. Contacta con el administrador.',
  banned_user: 'Tu cuenta está bloqueada. Contacta con el administrador.',
  email_not_found: 'El proveedor no ha compartido un email válido para tu cuenta.',
  state_mismatch: 'No se pudo completar el inicio de sesión. Inténtalo de nuevo.',
  invalid_code: 'No se pudo completar el inicio de sesión. Inténtalo de nuevo.',
  unable_to_get_user_info: 'No se pudo completar el inicio de sesión. Inténtalo de nuevo.',
};

/** Spanish message for a Better Auth OAuth callback `?error=` code. */
export function oauthErrorMessage(code: string): string {
  return (
    OAUTH_ERROR_MESSAGES[code.toLowerCase()] ??
    'No se pudo iniciar sesión con el proveedor seleccionado.'
  );
}
