import { createFileRoute, Link } from '@tanstack/react-router';
import { SiteHeader } from '@/components/shared/site-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const Route = createFileRoute('/register')({
  component: RegisterPage,
});

function RegisterPage() {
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
          <CardContent className="text-sm text-muted-foreground">
            {/* Phase 1: sign-up form with react-hook-form + TypeBox resolver. */}
            <p>
              ¿Ya tienes cuenta?{' '}
              <Link to="/login" className="text-foreground underline underline-offset-4">
                Inicia sesión
              </Link>
            </p>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
