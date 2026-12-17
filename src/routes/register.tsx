import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { AuthLayout, authSwitchLinkClass } from '@/components/shared/auth-layout';
import { FormError } from '@/components/shared/form-error';
import { oauthErrorMessage } from '@/domains/auth/auth-errors';
import { redirectIfSignedIn, validateAuthSearch } from '@/domains/auth/auth-guards';
import { OAuthButtons } from '@/domains/auth/oauth-buttons';
import { RegisterForm } from '@/domains/auth/register-form';

export const Route = createFileRoute('/register')({
  validateSearch: validateAuthSearch,
  beforeLoad: ({ context, search }) => redirectIfSignedIn({ context, redirectTo: search.redirect }),
  head: () => ({ meta: [{ title: 'Crear cuenta · Shortener' }] }),
  component: RegisterPage,
});

function RegisterPage() {
  const { redirect, error } = Route.useSearch();
  const navigate = useNavigate();

  const onSuccess = () => {
    if (redirect) void navigate({ href: redirect, replace: true });
    else void navigate({ to: '/dashboard', replace: true });
  };

  return (
    <AuthLayout
      title="Crear cuenta"
      description="Guarda tus enlaces y consulta sus estadísticas."
      footer={
        <>
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" search={redirect ? { redirect } : {}} className={authSwitchLinkClass}>
            Inicia sesión
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FormError message={error ? oauthErrorMessage(error) : null} />
        <div>
          <OAuthButtons callbackURL={redirect ?? '/dashboard'} errorCallbackURL="/register" />
          <RegisterForm onSuccess={onSuccess} />
        </div>
      </div>
    </AuthLayout>
  );
}
