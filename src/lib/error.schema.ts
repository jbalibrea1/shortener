import { type Static, t } from 'elysia';

/** Single error body shape returned by every API route (see src/api/infra/error-handler.ts). */
export const ErrorBody = t.Object({
  error: t.String(),
  code: t.String(),
});

export type ErrorBody = Static<typeof ErrorBody>;

export const ValidationErrorBody = t.Object({
  error: t.String(),
  code: t.Literal('VALIDATION'),
  details: t.Array(t.Object({ path: t.String(), message: t.String() })),
});

export type ValidationErrorBody = Static<typeof ValidationErrorBody>;
