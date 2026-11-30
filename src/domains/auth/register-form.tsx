import { useForm } from 'react-hook-form';
import { FormError } from '@/components/shared/form-error';
import { PasswordField } from '@/components/shared/password-field';
import { TextField } from '@/components/shared/text-field';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useSignUp } from '@/domains/auth/account.queries';
import { authErrorMessage } from '@/domains/auth/auth-errors';
import {
  MIN_PASSWORD_LENGTH,
  RegisterFormSchema,
  type RegisterFormValues,
} from '@/domains/auth/auth-forms.schema';
import { typeboxResolver } from '@/lib/typebox-resolver';

export function RegisterForm({ onSuccess }: { onSuccess: () => void }) {
  const signUp = useSignUp();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: typeboxResolver(RegisterFormSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const onSubmit = handleSubmit(({ name, email, password }) =>
    signUp.mutate({ name: name.trim(), email: email.trim(), password }, { onSuccess }),
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup className="gap-4">
        <FormError message={signUp.error ? authErrorMessage(signUp.error) : null} />
        <TextField
          label="Nombre"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <PasswordField
          label="Contraseña"
          autoComplete="new-password"
          description={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" disabled={signUp.isPending} className="w-full">
          {signUp.isPending && <Spinner data-icon="inline-start" />}
          Crear cuenta
        </Button>
      </FieldGroup>
    </form>
  );
}
