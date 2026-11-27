import { lazy, Suspense } from 'react';

// Lazy so neither devtools package ends up in the production bundle (import.meta.env.DEV is
// statically false there and the dynamic imports are dropped).
const RouterDevtools = lazy(() =>
  import('@tanstack/react-router-devtools').then((mod) => ({
    default: mod.TanStackRouterDevtools,
  })),
);

const QueryDevtools = lazy(() =>
  import('@tanstack/react-query-devtools').then((mod) => ({
    default: mod.ReactQueryDevtools,
  })),
);

export function Devtools() {
  if (!import.meta.env.DEV) return null;
  return (
    <Suspense fallback={null}>
      <RouterDevtools position="bottom-left" />
      <QueryDevtools buttonPosition="bottom-right" />
    </Suspense>
  );
}
