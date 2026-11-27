import { type ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { FormError } from '@/components/shared/form-error';
import { TextField } from '@/components/shared/text-field';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import {
  useChangeEmail,
  useChangePassword,
  useDeleteAccount,
  useUpdateName,
} from '@/domains/auth/account.queries';
import type { SessionUser } from '@/domains/auth/auth.queries';
import { authErrorMessage } from '@/domains/auth/auth-errors';
import {
  ChangeEmailFormSchema,
  type ChangeEmailFormValues,
  ChangePasswordFormSchema,
  type ChangePasswordFormValues,
  DeleteAccountFormSchema,
  type DeleteAccountFormValues,
  MIN_PASSWORD_LENGTH,
  ProfileFormSchema,
  type ProfileFormValues,
} from '@/domains/auth/auth-forms.schema';
import { typeboxResolver } from '@/lib/typebox-resolver';

type SettingsCardProps = {
  title: string;
  description: string;
  onSubmit: () => void;
  isPending: boolean;
  /** E.g. nothing changed yet. */
  disabled?: boolean;
  submitLabel: string;
  children: ReactNode;
};

function SettingsCard({
  title,
  description,
  onSubmit,
  isPending,
  disabled = false,
  submitLabel,
  children,
}: SettingsCardProps) {
  return (
    <Card>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-(--card-spacing)">
        <CardHeader>
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="max-w-md gap-4">{children}</FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={isPending || disabled}>
            {isPending && <Spinner data-icon="inline-start" />}
            {submitLabel}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export function ProfileCard({ user }: { user: SessionUser }) {
  const updateName = useUpdateName();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: typeboxResolver(ProfileFormSchema),
    defaultValues: { name: user.name },
  });

  const onSubmit = handleSubmit(({ name }) =>
    updateName.mutate(name.trim(), {
      onSuccess: () => {
        reset({ name: name.trim() });
        toast.success('Nombre actualizado');
      },
    }),
  );

  return (
    <SettingsCard
      title="Perfil"
      description="El nombre que se muestra en tu cuenta."
      onSubmit={onSubmit}
      isPending={updateName.isPending}
      disabled={!isDirty}
      submitLabel="Guardar"
    >
      <FormError message={updateName.error ? authErrorMessage(updateName.error) : null} />
      <TextField
        label="Nombre"
        autoComplete="name"
        error={errors.name?.message}
        {...register('name')}
      />
    </SettingsCard>
  );
}

export function EmailCard({ user }: { user: SessionUser }) {
  const changeEmail = useChangeEmail();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ChangeEmailFormValues>({
    resolver: typeboxResolver(ChangeEmailFormSchema),
    defaultValues: { email: user.email },
  });

  const onSubmit = handleSubmit(({ email }) =>
    changeEmail.mutate(email.trim(), {
      onSuccess: () => {
        reset({ email: email.trim() });
        toast.success('Email actualizado');
      },
    }),
  );

  return (
    <SettingsCard
      title="Email"
      description="Lo usas para iniciar sesión."
      onSubmit={onSubmit}
      isPending={changeEmail.isPending}
      disabled={!isDirty}
      submitLabel="Cambiar email"
    >
      <FormError message={changeEmail.error ? authErrorMessage(changeEmail.error) : null} />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
    </SettingsCard>
  );
}

export function PasswordCard() {
  const changePassword = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordFormValues>({
    resolver: typeboxResolver(ChangePasswordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const onSubmit = handleSubmit((values) =>
    changePassword.mutate(values, {
      onSuccess: () => {
        reset();
        toast.success('Contraseña cambiada. Se han cerrado tus otras sesiones.');
      },
    }),
  );

  return (
    <SettingsCard
      title="Contraseña"
      description="Al cambiarla se cerrará la sesión en tus otros dispositivos."
      onSubmit={onSubmit}
      isPending={changePassword.isPending}
      submitLabel="Cambiar contraseña"
    >
      <FormError
        message={
          changePassword.error
            ? authErrorMessage(changePassword.error, 'No se ha podido cambiar la contraseña.')
            : null
        }
      />
      <TextField
        label="Contraseña actual"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <TextField
        label="Nueva contraseña"
        type="password"
        autoComplete="new-password"
        description={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />
    </SettingsCard>
  );
}

export function DeleteAccountCard() {
  const [open, setOpen] = useState(false);
  const deleteAccount = useDeleteAccount();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<DeleteAccountFormValues>({
    resolver: typeboxResolver(DeleteAccountFormSchema),
    defaultValues: { password: '' },
  });

  const onOpenChange = (next: boolean) => {
    // Keep the dialog open while the request is in flight.
    if (deleteAccount.isPending) return;
    setOpen(next);
    if (!next) {
      reset();
      deleteAccount.reset();
    }
  };

  const onSubmit = handleSubmit(({ password }) =>
    deleteAccount.mutate(password, {
      onSuccess: () => toast.success('Tu cuenta se ha borrado.'),
    }),
  );

  return (
    <Card className="ring-destructive/30">
      <CardHeader>
        <CardTitle>
          <h2>Borrar cuenta</h2>
        </CardTitle>
        <CardDescription>
          Se borrarán tu cuenta, todos tus enlaces y sus estadísticas. No se puede deshacer.
        </CardDescription>
      </CardHeader>
      <CardFooter className="justify-end">
        <AlertDialog open={open} onOpenChange={onOpenChange}>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">Borrar mi cuenta</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
              <AlertDialogHeader>
                <AlertDialogTitle>¿Borrar tu cuenta definitivamente?</AlertDialogTitle>
                <AlertDialogDescription>
                  Tus enlaces dejarán de funcionar y perderás sus estadísticas. Escribe tu
                  contraseña para confirmar.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <FormError
                message={
                  deleteAccount.error
                    ? authErrorMessage(deleteAccount.error, 'No se ha podido borrar la cuenta.')
                    : null
                }
              />
              <TextField
                label="Contraseña"
                type="password"
                autoComplete="current-password"
                error={errors.password?.message}
                {...register('password')}
              />
              <AlertDialogFooter>
                <AlertDialogCancel type="button" disabled={deleteAccount.isPending}>
                  Cancelar
                </AlertDialogCancel>
                {/* A plain submit button: AlertDialogAction would close the dialog before the request. */}
                <Button type="submit" variant="destructive" disabled={deleteAccount.isPending}>
                  {deleteAccount.isPending && <Spinner data-icon="inline-start" />}
                  Borrar cuenta
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </CardFooter>
    </Card>
  );
}
