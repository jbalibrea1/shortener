import { type Env, EnvValidationError, parseEnv } from '@/lib/env.schema';

export type { Env } from '@/lib/env.schema';

function loadEnv(): Env {
  try {
    return parseEnv(process.env);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      // The logger depends on env, so fail fast with a plain message.
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

/** Validated environment, parsed once at startup. The process exits if it is invalid. */
export const env: Env = loadEnv();
