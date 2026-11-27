import { Link } from '@tanstack/react-router';
import { Link2Icon } from 'lucide-react';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { Button } from '@/components/ui/button';

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <Link2Icon className="size-5" aria-hidden="true" />
          Shortener
        </Link>
        <nav className="flex items-center gap-2" aria-label="Principal">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/login">Entrar</Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/register">Crear cuenta</Link>
          </Button>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
