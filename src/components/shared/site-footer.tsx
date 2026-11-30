import { Link } from '@tanstack/react-router';
import { Logo } from '@/components/shared/logo';

const footerLinkClass =
  'inline-flex min-h-10 items-center rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50';

export function SiteFooter() {
  return (
    <footer className="border-t pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <Logo className="self-start" />
          <p className="text-muted-foreground">
            Enlaces cortos con QR y estadísticas de cada clic.
          </p>
        </div>
        <nav aria-label="Pie de página" className="flex flex-wrap gap-x-6">
          <Link to="/login" className={footerLinkClass}>
            Entrar
          </Link>
          <Link to="/register" className={footerLinkClass}>
            Crear cuenta
          </Link>
          <Link to="/dashboard" className={footerLinkClass}>
            Panel
          </Link>
        </nav>
      </div>
    </footer>
  );
}
