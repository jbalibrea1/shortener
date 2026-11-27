import { type Static, Type } from '@sinclair/typebox';

// Mirrors the server config in auth.api.ts (minPasswordLength / maxPasswordLength).
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 72;

const Email = Type.String({
  pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
  maxLength: 254,
  errorMessage: 'Introduce un email válido.',
});

const NewPassword = Type.String({
  minLength: MIN_PASSWORD_LENGTH,
  maxLength: MAX_PASSWORD_LENGTH,
  errorMessage: `La contraseña debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres.`,
});

const RequiredPassword = Type.String({
  minLength: 1,
  errorMessage: 'Introduce tu contraseña.',
});

const Name = Type.String({
  minLength: 1,
  maxLength: 100,
  pattern: '\\S',
  errorMessage: 'Introduce tu nombre (máximo 100 caracteres).',
});

export const LoginFormSchema = Type.Object({ email: Email, password: RequiredPassword });
export type LoginFormValues = Static<typeof LoginFormSchema>;

export const RegisterFormSchema = Type.Object({ name: Name, email: Email, password: NewPassword });
export type RegisterFormValues = Static<typeof RegisterFormSchema>;

export const ProfileFormSchema = Type.Object({ name: Name });
export type ProfileFormValues = Static<typeof ProfileFormSchema>;

export const ChangeEmailFormSchema = Type.Object({ email: Email });
export type ChangeEmailFormValues = Static<typeof ChangeEmailFormSchema>;

export const ChangePasswordFormSchema = Type.Object({
  currentPassword: RequiredPassword,
  newPassword: NewPassword,
});
export type ChangePasswordFormValues = Static<typeof ChangePasswordFormSchema>;

export const DeleteAccountFormSchema = Type.Object({ password: RequiredPassword });
export type DeleteAccountFormValues = Static<typeof DeleteAccountFormSchema>;
