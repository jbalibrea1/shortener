import { Link } from '@tanstack/react-router';
import { Logo } from '@/components/shared/logo';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { UserMenu } from '@/components/shared/user-menu';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/domains/auth/auth.queries';

function HeaderAccount() {
  const { data: session, isPending } = useSession();

  // Placeholder of the same width avoids flashing "Entrar" to signed-in users on first load.
  if (isPending) return <Skeleton className="h-9 w-32" />;

  if (session) {
    return (
      <>
        <Button variant="ghost" asChild className="hidden sm:inline-flex">
          <Link to="/dashboard">Panel</Link>
        </Button>
        <UserMenu user={session.user} />
      </>
    );
  }

  return (
    <>
      <Button variant="ghost" asChild>
        <Link to="/login">Entrar</Link>
      </Button>
      <Button variant="outline" asChild>
        <Link to="/register">Crear cuenta</Link>
      </Button>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/70">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Principal">
          <HeaderAccount />
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
