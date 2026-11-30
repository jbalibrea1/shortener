import { describe, expect, test } from 'bun:test';
import { serializeError } from '@/lib/serialize-error';

/** Same shape as drizzle-orm's DrizzleQueryError. */
class FakeQueryError extends Error {
  readonly query: string;
  readonly params: unknown[];

  constructor(query: string, params: unknown[], cause: Error) {
    super(`Failed query: ${query}\nparams: ${params.join(',')}`, { cause });
    this.name = 'DrizzleQueryError';
    this.query = query;
    this.params = params;
  }
}

describe('serializeError', () => {
  test('query errors keep only name, code and the driver message', () => {
    const cause = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: 'ERR_POSTGRES_SERVER_ERROR',
      errno: '23505',
      detail: 'Key (email)=(victim@example.com) already exists.',
    });
    const err = new FakeQueryError(
      'insert into "user" ...',
      ['victim@example.com', '$hash'],
      cause,
    );

    const serialized = serializeError(err);
    expect(serialized).toEqual({
      name: 'DrizzleQueryError',
      code: 'ERR_POSTGRES_SERVER_ERROR',
      sqlState: '23505',
      cause: 'duplicate key value violates unique constraint',
    });
    expect(JSON.stringify(serialized)).not.toContain('victim@example.com');
    expect(JSON.stringify(serialized)).not.toContain('$hash');
  });

  test('query errors nested as a cause are sanitized too', () => {
    const query = new FakeQueryError('select', ['secret-param'], new Error('timeout'));
    const err = new Error('Request failed', { cause: query });
    expect(JSON.stringify(serializeError(err))).not.toContain('secret-param');
  });

  test('plain errors keep name, message, code and stack', () => {
    const err = Object.assign(new TypeError('bad'), { code: 'E_BAD' });
    expect(serializeError(err)).toMatchObject({ name: 'TypeError', message: 'bad', code: 'E_BAD' });
  });

  test('non-errors pass through', () => {
    expect(serializeError('x')).toBe('x');
    expect(serializeError({ a: 1 })).toEqual({ a: 1 });
  });
});
