import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/shared/site-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type AuthLayoutProps = {
  title: string;
  description: string;
  children: ReactNode;
  /** Link to the alternative flow (e.g. "¿No tienes cuenta? Regístrate"). */
  footer: ReactNode;
};

/** Centered card shared by the login and register pages. */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <>
      <SiteHeader />
      <main className="relative isolate flex flex-1 items-start justify-center px-4 py-10 sm:items-center sm:py-16">
        <div className="absolute inset-0 -z-10 bg-brand-glow" aria-hidden="true" />
        <div className="flex w-full max-w-sm flex-col gap-4">
          <Card className="shadow-lg shadow-primary/5">
            <CardHeader className="gap-1.5">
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
    </>
  );
}

export const authSwitchLinkClass =
  'inline-block py-2 font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50';
