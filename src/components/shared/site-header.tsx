import { Link } from '@tanstack/react-router';
import { Link2Icon } from 'lucide-react';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { UserMenu } from '@/components/shared/user-menu';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/domains/auth/auth.queries';

function HeaderAccount() {
  const { data: session, isPending } = useSession();

  // Placeholder of the same width avoids flashing "Entrar" to signed-in users on first load.
  if (isPending) return <Skeleton className="h-8 w-32" />;

  if (session) {
    return (
      <>
        <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
          <Link to="/dashboard">Panel</Link>
        </Button>
        <UserMenu user={session.user} />
      </>
    );
  }

  return (
    <>
      <Button variant="ghost" size="sm" asChild>
        <Link to="/login">Entrar</Link>
      </Button>
      <Button size="sm" asChild>
        <Link to="/register">Crear cuenta</Link>
      </Button>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <Link2Icon className="size-5" aria-hidden="true" />
          Shortener
        </Link>
        <nav className="flex items-center gap-2" aria-label="Principal">
          <HeaderAccount />
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
