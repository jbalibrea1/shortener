import { useForm } from 'react-hook-form';
import { FormError } from '@/components/shared/form-error';
import { PasswordField } from '@/components/shared/password-field';
import { TextField } from '@/components/shared/text-field';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useSignIn } from '@/domains/auth/account.queries';
import { authErrorMessage } from '@/domains/auth/auth-errors';
import { LoginFormSchema, type LoginFormValues } from '@/domains/auth/auth-forms.schema';
import { typeboxResolver } from '@/lib/typebox-resolver';

export function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const signIn = useSignIn();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: typeboxResolver(LoginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit((values) => signIn.mutate(values, { onSuccess }));

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup className="gap-4">
        <FormError message={signIn.error ? authErrorMessage(signIn.error) : null} />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <PasswordField
          label="Contraseña"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" disabled={signIn.isPending} className="w-full">
          {signIn.isPending && <Spinner data-icon="inline-start" />}
          Entrar
        </Button>
      </FieldGroup>
    </form>
  );
}
