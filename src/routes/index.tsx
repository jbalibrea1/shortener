import { createFileRoute } from '@tanstack/react-router';
import { HealthBadge } from '@/components/shared/health-badge';
import { SiteHeader } from '@/components/shared/site-header';

export const Route = createFileRoute('/')({
  component: LandingPage,
});

function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Acorta y analiza tus enlaces
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          Pega una URL larga y obtén un enlace corto con QR y estadísticas de cada clic.
        </p>
        {/* Phase 1: create-link form + result (copy, QR, share). */}
      </main>
      <footer className="border-t">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between px-4 text-sm text-muted-foreground">
          <span>Shortener</span>
          <HealthBadge />
        </div>
      </footer>
    </>
  );
}
