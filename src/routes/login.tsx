import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { SiteHeader } from '@/components/shared/site-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { redirectIfSignedIn, validateAuthSearch } from '@/domains/auth/auth-guards';
import { LoginForm } from '@/domains/auth/login-form';

export const Route = createFileRoute('/login')({
  validateSearch: validateAuthSearch,
  beforeLoad: ({ context, search }) => redirectIfSignedIn({ context, redirectTo: search.redirect }),
  head: () => ({ meta: [{ title: 'Iniciar sesión · Shortener' }] }),
  component: LoginPage,
});

function LoginPage() {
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
              <h1>Iniciar sesión</h1>
            </CardTitle>
            <CardDescription>Accede para gestionar tus enlaces.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <LoginForm onSuccess={onSuccess} />
            <p className="text-sm text-muted-foreground">
              ¿No tienes cuenta?{' '}
              <Link
                to="/register"
                search={redirect ? { redirect } : {}}
                className="text-foreground underline underline-offset-4"
              >
                Regístrate
              </Link>
            </p>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
