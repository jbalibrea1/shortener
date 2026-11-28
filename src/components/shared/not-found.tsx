import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, Link2OffIcon } from 'lucide-react';
import { SiteHeader } from '@/components/shared/site-header';
import { Button } from '@/components/ui/button';

/** Shown for unknown routes and, via the SPA fallback, for short codes that do not exist. */
export function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center sm:py-28">
        <div
          className="mb-6 flex size-12 items-center justify-center rounded-xl border bg-card text-muted-foreground"
          aria-hidden="true"
        >
          <Link2OffIcon className="size-6" />
        </div>
        <p className="inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
          <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
          Error 404
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          Este enlace no lleva a ningún sitio
        </h1>
        <p className="mt-3 max-w-md text-muted-foreground text-pretty">
          La página o el enlace corto que buscas no existe, ha caducado o se ha borrado. Revisa que
          la dirección esté bien escrita.
        </p>
        <div className="mt-8 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Button size="lg" asChild>
            <Link to="/">
              <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
              Volver al inicio
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link to="/dashboard">Ir al panel</Link>
          </Button>
        </div>
      </main>
    </>
  );
}
