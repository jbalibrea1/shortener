import { createFileRoute, Link } from '@tanstack/react-router';
import { SiteHeader } from '@/components/shared/site-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const Route = createFileRoute('/login')({
  component: LoginPage,
});

function LoginPage() {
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
          <CardContent className="text-sm text-muted-foreground">
            {/* Phase 1: react-hook-form + TypeBox resolver, then navigate to ?redirect. */}
            <p>
              ¿No tienes cuenta?{' '}
              <Link to="/register" className="text-foreground underline underline-offset-4">
                Regístrate
              </Link>
            </p>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
