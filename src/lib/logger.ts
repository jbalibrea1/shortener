import { env } from '@/lib/env';
import { serializeError } from '@/lib/serialize-error';

type Level = 'debug' | 'info' | 'warn' | 'error';
type Fields = Record<string, unknown>;

export interface Logger {
  debug(message: string, fields?: Fields): void;
  info(message: string, fields?: Fields): void;
  warn(message: string, fields?: Fields): void;
  error(message: string, fields?: Fields): void;
  child(bindings: Fields): Logger;
}

const LEVEL_WEIGHT: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const LEVEL_COLOR: Record<Level, string> = {
  debug: '\x1b[90m',
  info: '\x1b[36m',
  warn: '\x1b[33m',
  error: '\x1b[31m',
};
const RESET = '\x1b[0m';

const isProduction = env.NODE_ENV === 'production';
const minLevel: Level = isProduction ? 'info' : env.NODE_ENV === 'test' ? 'warn' : 'debug';

// Every Error passed in any field goes through serializeError, so no call site can leak SQL
// parameters by logging `{ err }`.
function normalize(fields: Fields): Fields {
  const result: Fields = {};
  for (const [key, value] of Object.entries(fields)) result[key] = serializeError(value);
  return result;
}

function write(level: Level, message: string, fields: Fields): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[minLevel]) return;

  const data = normalize(fields);
  const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;

  if (isProduction) {
    const line = { level, time: new Date().toISOString(), msg: message, ...data };
    stream.write(`${JSON.stringify(line)}\n`);
    return;
  }

  const time = new Date().toISOString().slice(11, 23);
  const extra = Object.keys(data).length > 0 ? ` ${JSON.stringify(data)}` : '';
  stream.write(
    `${time} ${LEVEL_COLOR[level]}${level.toUpperCase().padEnd(5)}${RESET} ${message}${extra}\n`,
  );
}

function createLogger(bindings: Fields = {}): Logger {
  const log =
    (level: Level) =>
    (message: string, fields: Fields = {}) =>
      write(level, message, { ...bindings, ...fields });

  return {
    debug: log('debug'),
    info: log('info'),
    warn: log('warn'),
    error: log('error'),
    child: (extra) => createLogger({ ...bindings, ...extra }),
  };
}

export const logger: Logger = createLogger();
