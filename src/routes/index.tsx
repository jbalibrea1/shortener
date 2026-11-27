import { createFileRoute, Link } from '@tanstack/react-router';
import { BarChart3Icon, QrCodeIcon, ShieldCheckIcon, ZapIcon } from 'lucide-react';
import { useState } from 'react';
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
        <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6 px-4 pt-16 pb-12 text-center sm:pt-24">
          <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
            Acorta y analiza tus enlaces
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground text-balance">
            Pega una URL larga y obtén un enlace corto con QR y estadísticas de cada clic.
          </p>
          <CreateLinkForm variant="hero" onCreated={setCreated} />
          {created && <LinkResultCard link={created} showStatsLink={user !== null} />}
          {!user && created && (
            <p className="text-sm text-muted-foreground">
              <Link to="/register" className="text-foreground underline underline-offset-4">
                Crea una cuenta
              </Link>{' '}
              para guardar tus enlaces y ver sus estadísticas.
            </p>
          )}
        </section>

        <section aria-labelledby="features-title" className="border-t bg-muted/30">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16">
            <h2 id="features-title" className="text-center text-2xl font-semibold tracking-tight">
              Todo lo que necesitas para compartir enlaces
            </h2>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, description }) => (
                <li key={title} className="flex flex-col gap-2">
                  <Icon className="size-6 text-muted-foreground" aria-hidden="true" />
                  <h3 className="font-medium">{title}</h3>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </li>
              ))}
            </ul>
            {!user && (
              <div className="flex flex-col items-center gap-3 text-center">
                <p className="text-muted-foreground">
                  Gratis. Regístrate para gestionar tus enlaces desde un panel.
                </p>
                <Button size="lg" asChild>
                  <Link to="/register">Crear cuenta gratis</Link>
                </Button>
              </div>
            )}
          </div>
        </section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex h-12 max-w-6xl items-center px-4 text-sm text-muted-foreground">
          <span>Shortener</span>
        </div>
      </footer>
    </>
  );
}
