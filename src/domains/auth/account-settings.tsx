import { LockIcon, MailIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { FormError } from '@/components/shared/form-error';
import { PasswordField } from '@/components/shared/password-field';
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
import { Badge } from '@/components/ui/badge';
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
import { useChangePassword, useDeleteAccount, useUpdateName } from '@/domains/auth/account.queries';
import type { SessionUser } from '@/domains/auth/auth.queries';
import { authErrorMessage } from '@/domains/auth/auth-errors';
import {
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
        <CardFooter className="justify-end border-t">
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

// Changing the email is disabled on the server until email verification exists: without it,
// anyone with a session could repoint an account (including an admin's) to an address they own.
export function EmailCard({ user }: { user: SessionUser }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Email</h2>
        </CardTitle>
        <CardDescription>Lo usas para iniciar sesión.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex max-w-md flex-col gap-2">
          <div className="flex min-w-0 items-center gap-3 rounded-lg border bg-muted/50 px-3 py-2.5">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-md bg-background text-muted-foreground ring-1 ring-border"
              aria-hidden="true"
            >
              <MailIcon className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate font-medium" title={user.email}>
              <span className="sr-only">Email actual: </span>
              {user.email}
            </span>
            <Badge variant="outline" className="shrink-0 gap-1 text-muted-foreground">
              <LockIcon aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">No editable</span>
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            El cambio de email estará disponible cuando se añada la verificación por correo.
          </p>
        </div>
      </CardContent>
    </Card>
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
      <PasswordField
        label="Contraseña actual"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <PasswordField
        label="Nueva contraseña"
        autoComplete="new-password"
        description={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres.`}
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />
    </SettingsCard>
  );
}

export function DeleteAccountCard({ requirePassword = true }: { requirePassword?: boolean }) {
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

  const onDeleted = () => toast.success('Tu cuenta se ha borrado.');

  const onSubmitWithPassword = handleSubmit(({ password }) =>
    deleteAccount.mutate(password, { onSuccess: onDeleted }),
  );

  const onSubmitWithoutPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    deleteAccount.mutate(undefined, { onSuccess: onDeleted });
  };

  return (
    <Card className="ring-destructive/30 dark:ring-destructive/40">
      <CardHeader>
        <CardTitle>
          <h2 className="text-destructive">Borrar cuenta</h2>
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
            <form
              onSubmit={requirePassword ? onSubmitWithPassword : onSubmitWithoutPassword}
              noValidate
              className="flex flex-col gap-4"
            >
              <AlertDialogHeader>
                <AlertDialogTitle>¿Borrar tu cuenta definitivamente?</AlertDialogTitle>
                <AlertDialogDescription>
                  {requirePassword
                    ? 'Tus enlaces dejarán de funcionar y perderás sus estadísticas. Escribe tu contraseña para confirmar.'
                    : 'Tus enlaces dejarán de funcionar y perderás sus estadísticas. Esta acción no se puede deshacer.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <FormError
                message={
                  deleteAccount.error
                    ? authErrorMessage(deleteAccount.error, 'No se ha podido borrar la cuenta.')
                    : null
                }
              />
              {requirePassword && (
                <PasswordField
                  label="Contraseña"
                  autoComplete="current-password"
                  error={errors.password?.message}
                  {...register('password')}
                />
              )}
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
