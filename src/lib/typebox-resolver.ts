import { toNestErrors, validateFieldsNatively } from '@hookform/resolvers';
import type { Static, TObject } from '@sinclair/typebox';
import { Errors } from '@sinclair/typebox/errors';
import type { FieldError, Resolver } from 'react-hook-form';

// @hookform/resolvers/typebox targets TypeBox 1.x; Elysia ships 0.34 (`@sinclair/typebox`).
export function typeboxResolver<T extends TObject>(schema: T): Resolver<Static<T>> {
  return async (values, _context, options) => {
    const fieldErrors: Record<string, FieldError> = {};

    for (const issue of Errors(schema, values)) {
      // TypeBox paths are JSON pointers ("/password"); react-hook-form uses dotted names.
      const name = issue.path.split('/').slice(1).join('.');
      if (fieldErrors[name]) continue;
      // Schemas may set `errorMessage` to override TypeBox's English message.
      const custom: unknown = issue.schema.errorMessage;
      fieldErrors[name] = {
        type: String(issue.type),
        message: typeof custom === 'string' ? custom : issue.message,
      };
    }

    if (Object.keys(fieldErrors).length > 0) {
      return { values: {}, errors: toNestErrors(fieldErrors, options) };
    }

    if (options.shouldUseNativeValidation) validateFieldsNatively({}, options);
    return { values, errors: {} };
  };
}
