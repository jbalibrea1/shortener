import '@/styles/globals.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { clearSession } from '@/domains/auth/auth.queries';
import { unauthorizedRedirect } from '@/domains/auth/auth-guards';
import { queryClient, setOnUnauthorized } from '@/lib/query-client';
import { routeTree } from '@/routeTree.gen';

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  // Preloaded data is cached by TanStack Query, so the router should always defer to it.
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

setOnUnauthorized(async () => {
  // latestLocation includes a navigation still loading, so its loader's 401 returns there.
  const search = unauthorizedRedirect(router.latestLocation.href);
  if (!search) return;
  // Clear first: /login's guard reads the cached session and would bounce a "signed-in" user back.
  clearSession(queryClient);
  await router.navigate({ to: '/login', search, replace: true });
});

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
