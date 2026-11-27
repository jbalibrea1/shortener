import { createFileRoute, Link } from '@tanstack/react-router';
import { BarChart3Icon, QrCodeIcon, ShieldCheckIcon, SparklesIcon, ZapIcon } from 'lucide-react';
import { useState } from 'react';
import { SiteFooter } from '@/components/shared/site-footer';
import { SiteHeader } from '@/components/shared/site-header';
import { Button } from '@/components/ui/button';
import { useSessionUser } from '@/domains/auth/auth.queries';
import { CreateLinkForm } from '@/domains/links/create-link-form';
import { LinkResultCard } from '@/domains/links/link-result-card';
import type { LinkItem } from '@/domains/links/links.queries';

export const Route = createFileRoute('/')({
  component: LandingPage,
});

const FEATURES = [
  {
    icon: ZapIcon,
    title: 'Redirección al instante',
    description: 'Cada visita se sirve desde caché, sin esperas para quien hace clic.',
  },
  {
    icon: QrCodeIcon,
    title: 'Código QR',
    description: 'Descarga el QR de cualquier enlace para imprimirlo o compartirlo.',
  },
  {
    icon: BarChart3Icon,
    title: 'Estadísticas de cada clic',
    description: 'Clics por día, países, navegadores, dispositivos y referrers.',
  },
  {
    icon: ShieldCheckIcon,
    title: 'Enlaces seguros',
    description: 'Bloqueamos destinos privados o locales para evitar abusos.',
  },
] as const;

function LandingPage() {
  const user = useSessionUser();
  const [created, setCreated] = useState<LinkItem | null>(null);

  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col">
        <section className="relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-10 bg-brand-glow" aria-hidden="true" />
          <div className="absolute inset-0 -z-10 bg-dot-grid" aria-hidden="true" />
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6 px-4 pt-12 pb-16 text-center sm:gap-8 sm:pt-24 sm:pb-24">
            <p className="inline-flex items-center gap-1.5 rounded-full border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs backdrop-blur">
              <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
              Gratis y sin registro
            </p>
            <div className="flex flex-col gap-4">
              <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-6xl">
                Acorta y <span className="text-primary">analiza</span> tus enlaces
              </h1>
              <p className="mx-auto max-w-xl text-base text-muted-foreground text-pretty sm:text-lg">
                Pega una URL larga y obtén un enlace corto con QR y estadísticas de cada clic.
              </p>
            </div>
            <div className="w-full rounded-2xl border bg-card/80 p-2 shadow-lg shadow-primary/5 backdrop-blur sm:p-3">
              <CreateLinkForm variant="hero" onCreated={setCreated} />
            </div>
            {created && <LinkResultCard link={created} showStatsLink={user !== null} />}
            {!user && created && (
              <p className="text-sm text-muted-foreground">
                <Link
                  to="/register"
                  className="font-medium text-primary underline underline-offset-4 hover:no-underline"
                >
                  Crea una cuenta
                </Link>{' '}
                para guardar tus enlaces y ver sus estadísticas.
              </p>
            )}
          </div>
        </section>

        <section aria-labelledby="features-title" className="border-t bg-muted/40">
          <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16 sm:py-20">
            <div className="mx-auto flex max-w-2xl flex-col gap-2 text-center">
              <h2
                id="features-title"
                className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
              >
                Todo lo que necesitas para compartir enlaces
              </h2>
              <p className="text-muted-foreground text-pretty">
                Sin configuraciones ni complicaciones: pega, comparte y mide.
              </p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, description }) => (
                <li
                  key={title}
                  className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs"
                >
                  <span
                    className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"
                    aria-hidden="true"
                  >
                    <Icon className="size-5" />
                  </span>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </li>
              ))}
            </ul>
            {!user && (
              <div className="flex flex-col items-center gap-4 rounded-2xl border bg-card p-8 text-center shadow-xs">
                <div className="flex flex-col gap-1">
                  <p className="text-lg font-semibold">¿Quieres gestionar tus enlaces?</p>
                  <p className="text-muted-foreground">
                    Regístrate gratis y tendrás un panel con todos tus enlaces y sus clics.
                  </p>
                </div>
                <Button size="lg" asChild className="w-full sm:w-auto sm:px-6">
                  <Link to="/register">Crear cuenta gratis</Link>
                </Button>
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
