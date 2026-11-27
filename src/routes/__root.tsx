import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, HeadContent, Outlet } from '@tanstack/react-router';
import { Devtools } from '@/components/shared/devtools';
import { NotFound } from '@/components/shared/not-found';
import { RouteError } from '@/components/shared/route-error';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';

export type RouterContext = {
  queryClient: QueryClient;
};

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
});

function RootLayout() {
  return (
    <TooltipProvider>
      {/* React 19 hoists the route `head` tags (e.g. robots noindex) into <head>. */}
      <HeadContent />
      <div className="flex min-h-svh flex-col">
        <Outlet />
      </div>
      <Toaster />
      <Devtools />
    </TooltipProvider>
  );
}
