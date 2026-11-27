import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { AuthLayout, authSwitchLinkClass } from '@/components/shared/auth-layout';
import { redirectIfSignedIn, validateAuthSearch } from '@/domains/auth/auth-guards';
import { RegisterForm } from '@/domains/auth/register-form';

export const Route = createFileRoute('/register')({
  validateSearch: validateAuthSearch,
  beforeLoad: ({ context, search }) => redirectIfSignedIn({ context, redirectTo: search.redirect }),
  head: () => ({ meta: [{ title: 'Crear cuenta · Shortener' }] }),
  component: RegisterPage,
});

function RegisterPage() {
  const { redirect } = Route.useSearch();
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
      <RegisterForm onSuccess={onSuccess} />
    </AuthLayout>
  );
}
