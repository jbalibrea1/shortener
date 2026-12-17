import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { AuthLayout, authSwitchLinkClass } from '@/components/shared/auth-layout';
import { FormError } from '@/components/shared/form-error';
import { oauthErrorMessage } from '@/domains/auth/auth-errors';
import { redirectIfSignedIn, validateAuthSearch } from '@/domains/auth/auth-guards';
import { LoginForm } from '@/domains/auth/login-form';
import { OAuthButtons } from '@/domains/auth/oauth-buttons';

export const Route = createFileRoute('/login')({
  validateSearch: validateAuthSearch,
  beforeLoad: ({ context, search }) => redirectIfSignedIn({ context, redirectTo: search.redirect }),
  head: () => ({ meta: [{ title: 'Iniciar sesión · Shortener' }] }),
  component: LoginPage,
});

function LoginPage() {
  const { redirect, error } = Route.useSearch();
  const navigate = useNavigate();

  const onSuccess = () => {
    if (redirect) void navigate({ href: redirect, replace: true });
    else void navigate({ to: '/dashboard', replace: true });
  };

  return (
    <AuthLayout
      title="Iniciar sesión"
      description="Accede para gestionar tus enlaces."
      footer={
        <>
          ¿No tienes cuenta?{' '}
          <Link
            to="/register"
            search={redirect ? { redirect } : {}}
            className={authSwitchLinkClass}
          >
            Regístrate
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FormError message={error ? oauthErrorMessage(error) : null} />
        <div>
          <OAuthButtons callbackURL={redirect ?? '/dashboard'} errorCallbackURL="/login" />
          <LoginForm onSuccess={onSuccess} />
        </div>
      </div>
    </AuthLayout>
  );
}
