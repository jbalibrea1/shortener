import type { ReactNode } from 'react';
import { Logo } from '@/components/shared/logo';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type AuthLayoutProps = {
  title: string;
  description: string;
  children: ReactNode;
  /** Link to the alternative flow (e.g. "¿No tienes cuenta? Regístrate"). */
  footer: ReactNode;
};

/** Centered card shared by the login and register pages (shadcn login-03 layout). */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-start gap-6 bg-muted/50 px-4 pt-[max(--spacing(16),env(safe-area-inset-top))] pb-10 sm:justify-center sm:py-16 dark:bg-background">
      <div className="absolute top-3 right-3 pt-[env(safe-area-inset-top)]">
        <ThemeToggle />
      </div>
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Logo className="self-center" />
        <Card>
          <CardHeader className="gap-1.5 text-center">
            <CardTitle className="text-xl font-semibold tracking-tight">
              <h1>{title}</h1>
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">{footer}</p>
      </div>
    </main>
  );
}

export const authSwitchLinkClass =
  'inline-block py-2 font-medium text-foreground underline decoration-primary decoration-2 underline-offset-4 outline-none hover:decoration-foreground focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50';
