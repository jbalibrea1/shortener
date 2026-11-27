import { type Static, Type } from '@sinclair/typebox';

/**
 * Client-side presence check only; the server runs the real URL rules (url-safety.shared.ts),
 * including the length limit. MAX_URL_LENGTH is not imported on purpose: that module pulls
 * ipaddr.js into the landing bundle.
 */
export const CreateLinkFormSchema = Type.Object({
  url: Type.String({
    minLength: 1,
    pattern: '\\S',
    errorMessage: 'Introduce la URL que quieres acortar.',
  }),
});

export type CreateLinkFormValues = Static<typeof CreateLinkFormSchema>;

const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;

/** People often paste "example.com/page": assume https instead of rejecting it as invalid. */
export function normalizeUrlInput(input: string): string {
  const trimmed = input.trim();
  return HAS_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
}
