import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { SiteHeader } from '@/components/shared/site-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
    <>
      <SiteHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>
              <h1>Crear cuenta</h1>
            </CardTitle>
            <CardDescription>Guarda tus enlaces y consulta sus estadísticas.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <RegisterForm onSuccess={onSuccess} />
            <p className="text-sm text-muted-foreground">
              ¿Ya tienes cuenta?{' '}
              <Link
                to="/login"
                search={redirect ? { redirect } : {}}
                className="text-foreground underline underline-offset-4"
              >
                Inicia sesión
              </Link>
            </p>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
