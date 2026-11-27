import { type ErrorComponentProps, useRouter } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';

/** Default error boundary for routes (failed loaders/guards, render errors). */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">Algo ha salido mal</h1>
      <p className="max-w-md text-muted-foreground">{errorMessage(error)}</p>
      <Button
        onClick={() => {
          reset();
          void router.invalidate();
        }}
      >
        Reintentar
      </Button>
    </main>
  );
}
