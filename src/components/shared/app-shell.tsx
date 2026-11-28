import { Link, useLocation } from '@tanstack/react-router';
import {
  ChevronsUpDownIcon,
  LayoutDashboardIcon,
  Link2Icon,
  type LucideIcon,
  SettingsIcon,
  ShieldIcon,
} from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';
import { Logo } from '@/components/shared/logo';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { UserIdentity, UserMenuItems } from '@/components/shared/user-menu';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { isAdmin, type SessionUser } from '@/domains/auth/auth.queries';

type NavItem = {
  to: '/dashboard' | '/dashboard/links' | '/dashboard/settings' | '/admin';
  label: string;
  icon: LucideIcon;
  /** Active only on the exact path (otherwise also on its children). */
  exact: boolean;
};

const MAIN_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Resumen', icon: LayoutDashboardIcon, exact: true },
  { to: '/dashboard/links', label: 'Enlaces', icon: Link2Icon, exact: false },
];

const ACCOUNT_NAV: NavItem[] = [
  { to: '/dashboard/settings', label: 'Ajustes', icon: SettingsIcon, exact: true },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Administración', icon: ShieldIcon, exact: true },
];

/** Breadcrumb trail for the header bar, derived from the path (presentation only). */
function breadcrumbFor(pathname: string): { label: string; to?: NavItem['to'] }[] {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin') return [{ label: 'Administración' }];
  if (path === '/dashboard/settings') return [{ label: 'Ajustes' }];
  if (path === '/dashboard/links') return [{ label: 'Enlaces' }];
  if (path.startsWith('/dashboard/links/')) {
    const code = decodeURIComponent(path.slice('/dashboard/links/'.length));
    return [{ label: 'Enlaces', to: '/dashboard/links' }, { label: `/${code}` }];
  }
  return [{ label: 'Resumen' }];
}

function isActive(pathname: string, item: NavItem): boolean {
  const path = pathname.replace(/\/+$/, '') || '/';
  return item.exact ? path === item.to : path === item.to || path.startsWith(`${item.to}/`);
}

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const active = isActive(pathname, item);
            const Icon = item.icon;
            return (
              <SidebarMenuItem key={item.to}>
                <SidebarMenuButton
                  asChild
                  isActive={active}
                  tooltip={item.label}
                  className="text-sidebar-foreground/80 data-[active=true]:[&>svg]:text-primary-ink"
                >
                  <Link
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (isMobile) setOpenMobile(false);
                    }}
                  >
                    <Icon aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function NavUser({ user }: { user: SessionUser }) {
  const { isMobile } = useSidebar();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              aria-label={`Menú de usuario: ${user.name || user.email}`}
            >
              <UserIdentity user={user} />
              <ChevronsUpDownIcon className="ml-auto text-muted-foreground" aria-hidden="true" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? 'top' : 'right'}
            align="end"
            sideOffset={8}
            className="min-w-60"
          >
            <UserMenuItems user={user} />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function AppSidebar({ user }: { user: SessionUser }) {
  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            {/* Same 32px row as the menu buttons, so the mark stays put when collapsed. */}
            <Logo
              className="min-h-8 w-full px-0.5 group-data-[collapsible=icon]:px-0.5"
              wordmarkClassName="group-data-[collapsible=icon]:sr-only"
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavGroup label="Panel" items={MAIN_NAV} />
        <NavGroup label="Cuenta" items={ACCOUNT_NAV} />
        {isAdmin(user) && <NavGroup label="Moderación" items={ADMIN_NAV} />}
      </SidebarContent>
      <SidebarFooter className="pb-[max(--spacing(2),env(safe-area-inset-bottom))]">
        <NavUser user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function AppHeader() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const crumbs = breadcrumbFor(pathname);

  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 backdrop-blur supports-backdrop-filter:bg-background/75 md:rounded-t-xl">
      <div className="flex w-full min-w-0 items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1.5" />
        <Separator
          orientation="vertical"
          className="mx-2 data-vertical:h-4 data-vertical:self-center"
        />
        <Breadcrumb aria-label="Ruta" className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            {crumbs.map((crumb, index) => (
              <Fragment key={crumb.label}>
                {index > 0 && <BreadcrumbSeparator />}
                <BreadcrumbItem className="min-w-0">
                  {crumb.to ? (
                    <BreadcrumbLink
                      asChild
                      className="inline-flex items-center pointer-coarse:min-h-10"
                    >
                      <Link to={crumb.to}>{crumb.label}</Link>
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage className="truncate font-medium">{crumb.label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

/**
 * Signed-in app frame (dashboard + admin): shadcn inset sidebar, collapsible to icons on
 * desktop and an off-canvas sheet on mobile, plus a header bar with trigger and breadcrumb.
 */
export function AppShell({ user, children }: { user: SessionUser; children: ReactNode }) {
  // The sidebar primitive persists its state in the `sidebar_state` cookie; restore it here.
  const [defaultOpen] = useState(() => !document.cookie.includes('sidebar_state=false'));

  return (
    <SidebarProvider defaultOpen={defaultOpen} className="flex-1">
      <AppSidebar user={user} />
      <SidebarInset className="min-w-0 md:peer-data-[variant=inset]:shadow-none md:peer-data-[variant=inset]:ring-1 md:peer-data-[variant=inset]:ring-sidebar-border">
        <AppHeader />
        <div className="@container/main flex flex-1 flex-col">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
            {children}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
