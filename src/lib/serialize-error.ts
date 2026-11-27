const MAX_CAUSE_DEPTH = 3;

type SerializedError = Record<string, unknown>;

function stringCode(err: object): string | undefined {
  if (!('code' in err)) return undefined;
  const { code } = err;
  return typeof code === 'string' || typeof code === 'number' ? String(code) : undefined;
}

/**
 * Drizzle wraps driver errors in DrizzleQueryError, whose message (and so its stack) embeds the
 * SQL and its bound parameters: emails, IPs, password hashes... Recognized by shape so it also
 * covers other wrappers that carry `query` + `params`.
 */
function isQueryError(err: Error): boolean {
  return 'query' in err && 'params' in err;
}

/** SQLSTATE of Bun's PostgresError (its `code` is Bun's own ERR_POSTGRES_* code). */
function sqlState(err: Error): string | undefined {
  return 'errno' in err && typeof err.errno === 'string' ? err.errno : undefined;
}

/**
 * Log-safe view of an error. Query errors keep only name, code and the driver's message (from
 * `cause`): never SQL text, parameters nor `detail` (Postgres puts row values there).
 */
export function serializeError(err: unknown, depth = 0): unknown {
  if (!(err instanceof Error)) return err;

  if (isQueryError(err)) {
    const cause = err.cause instanceof Error ? err.cause : undefined;
    return {
      name: err.name,
      code: cause ? stringCode(cause) : stringCode(err),
      sqlState: cause ? sqlState(cause) : undefined,
      cause: cause?.message,
    } satisfies SerializedError;
  }

  const result: SerializedError = { name: err.name, message: err.message };
  const code = stringCode(err);
  if (code !== undefined) result.code = code;
  const state = sqlState(err);
  if (state !== undefined) result.sqlState = state;
  result.stack = err.stack;
  if (err.cause !== undefined && depth < MAX_CAUSE_DEPTH) {
    result.cause = serializeError(err.cause, depth + 1);
  }
  return result;
}
