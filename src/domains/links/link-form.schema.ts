import { type Static, Type } from '@sinclair/typebox';

// Presence check only; the server runs the real URL rules. MAX_URL_LENGTH is not imported on
// purpose: that module pulls ipaddr.js into the landing bundle.
export const CreateLinkFormSchema = Type.Object({
  url: Type.String({
    minLength: 1,
    pattern: '\\S',
    errorMessage: 'Introduce la URL que quieres acortar.',
  }),
  customCode: Type.Optional(Type.String()),
});

export type CreateLinkFormValues = Static<typeof CreateLinkFormSchema>;

export const EditLinkFormSchema = Type.Object({
  url: Type.String({
    minLength: 1,
    pattern: '\\S',
    errorMessage: 'Introduce la URL de destino.',
  }),
  title: Type.String({
    maxLength: 200,
    errorMessage: 'El título no puede superar los 200 caracteres.',
  }),
});

export type EditLinkFormValues = Static<typeof EditLinkFormSchema>;

const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;

/** People often paste "example.com/page": assume https instead of rejecting it as invalid. */
export function normalizeUrlInput(input: string): string {
  const trimmed = input.trim();
  return HAS_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
}
