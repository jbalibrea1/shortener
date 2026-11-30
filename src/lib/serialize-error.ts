const MAX_CAUSE_DEPTH = 3;

type SerializedError = Record<string, unknown>;

function stringCode(err: object): string | undefined {
  if (!('code' in err)) return undefined;
  const { code } = err;
  return typeof code === 'string' || typeof code === 'number' ? String(code) : undefined;
}

// DrizzleQueryError's message and stack embed SQL params (emails, hashes); matched by shape.
function isQueryError(err: Error): boolean {
  return 'query' in err && 'params' in err;
}

// Bun's PostgresError keeps SQLSTATE in `errno`; its `code` is ERR_POSTGRES_*.
function sqlState(err: Error): string | undefined {
  return 'errno' in err && typeof err.errno === 'string' ? err.errno : undefined;
}

/** Log-safe: query errors never expose SQL, params nor `detail` (Postgres puts row values there). */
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
