import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';

/** Shown for unknown routes and, via the SPA fallback, for short codes that do not exist. */
export function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <p className="font-mono text-6xl font-bold text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold">Enlace no encontrado</h1>
      <p className="max-w-md text-muted-foreground">
        La página o el enlace corto que buscas no existe o ya no está disponible.
      </p>
      <Button asChild className="mt-2">
        <Link to="/">Volver al inicio</Link>
      </Button>
    </main>
  );
}
