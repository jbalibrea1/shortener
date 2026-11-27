import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, Link2OffIcon } from 'lucide-react';
import { SiteHeader } from '@/components/shared/site-header';
import { Button } from '@/components/ui/button';

/** Shown for unknown routes and, via the SPA fallback, for short codes that do not exist. */
export function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="relative isolate flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-20 text-center sm:py-28">
        <div className="absolute inset-0 -z-10 bg-brand-glow" aria-hidden="true" />
        <div
          className="mb-6 flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/20"
          aria-hidden="true"
        >
          <Link2OffIcon className="size-8" />
        </div>
        <p className="font-mono text-sm font-medium tracking-widest text-primary">ERROR 404</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-balance sm:text-4xl">
          Este enlace no lleva a ningún sitio
        </h1>
        <p className="mt-4 max-w-md text-muted-foreground text-pretty">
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
        </div>
      </main>
    </>
  );
}
