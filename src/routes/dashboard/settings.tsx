import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/shared/page-header';
import { useUserAccounts } from '@/domains/auth/account.queries';
import {
  DeleteAccountCard,
  EmailCard,
  PasswordCard,
  ProfileCard,
} from '@/domains/auth/account-settings';
import { useSessionUser } from '@/domains/auth/auth.queries';

export const Route = createFileRoute('/dashboard/settings')({
  head: () => ({ meta: [{ title: 'Ajustes · Shortener' }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { session } = Route.useRouteContext();
  const user = useSessionUser() ?? session.user;
  const { data: accounts } = useUserAccounts();
  const hasPassword = accounts ? accounts.some((acc) => acc.providerId === 'credential') : true;

  return (
    <>
      <PageHeader title="Ajustes" description="Gestiona tu perfil y tu cuenta." />
      <div className="flex max-w-3xl flex-col gap-6">
        <ProfileCard user={user} />
        <EmailCard user={user} />
        {hasPassword && <PasswordCard />}
        <DeleteAccountCard requirePassword={hasPassword} />
      </div>
    </>
  );
}
