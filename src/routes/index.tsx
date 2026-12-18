import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRightIcon, BarChart3Icon, QrCodeIcon, ShieldCheckIcon, ZapIcon } from 'lucide-react';
import { useState } from 'react';
import { FlipCode } from '@/components/shared/flip-code';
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
        <section className="relative isolate">
          <div className="absolute inset-0 -z-10 bg-hero-glow" aria-hidden="true" />
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-8 px-4 pt-14 pb-16 text-center sm:gap-10 sm:pt-28 sm:pb-24">
            <div className="flex flex-col items-center gap-5">
              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                  Ir a tu panel
                  <ArrowRightIcon className="size-3" aria-hidden="true" />
                </Link>
              ) : (
                <p className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                  Gratis y sin registro
                </p>
              )}
              <h1 className="max-w-2xl text-4xl font-semibold tracking-tighter text-balance sm:text-6xl">
                Acorta y analiza tus enlaces
                <FlipCode className="mt-1 block sm:mt-2" />
              </h1>
              <p className="mx-auto max-w-lg text-base text-muted-foreground text-pretty sm:text-lg">
                Pega una URL larga y obtén un enlace corto con QR y estadísticas de cada clic.
              </p>
            </div>
            <div className="w-full max-w-xl">
              <CreateLinkForm variant="hero" onCreated={setCreated} />
            </div>
            {created && <LinkResultCard link={created} showStatsLink={user !== null} />}
            {!user && created && (
              <p className="text-sm text-muted-foreground">
                <Link
                  to="/register"
                  className="font-medium text-foreground underline decoration-primary decoration-2 underline-offset-4 hover:decoration-foreground"
                >
                  Crea una cuenta
                </Link>{' '}
                para guardar tus enlaces y ver sus estadísticas.
              </p>
            )}
          </div>
        </section>

        <section aria-labelledby="features-title" className="border-t">
          <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16 sm:py-24">
            <div className="flex max-w-2xl flex-col gap-2">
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
            <ul className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, description }) => (
                <li key={title} className="flex flex-col gap-3 bg-card p-6">
                  <span
                    className="flex size-9 items-center justify-center rounded-lg border bg-background text-primary-ink"
                    aria-hidden="true"
                  >
                    <Icon className="size-4.5" />
                  </span>
                  <h3 className="mt-1 font-medium">{title}</h3>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </li>
              ))}
            </ul>
            {!user && (
              <div className="flex flex-col items-start gap-4 rounded-xl border bg-muted/40 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
                <div className="flex flex-col gap-1">
                  <p className="text-lg font-semibold tracking-tight">
                    ¿Quieres gestionar tus enlaces?
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Regístrate gratis y tendrás un panel con todos tus enlaces y sus clics.
                  </p>
                </div>
                <Button size="lg" asChild className="w-full sm:w-auto">
                  <Link to="/register">
                    Crear cuenta gratis
                    <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
                  </Link>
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
