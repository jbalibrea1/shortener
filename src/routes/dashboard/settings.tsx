import { createFileRoute } from '@tanstack/react-router';
import { PagePlaceholder } from '@/components/shared/page-placeholder';

export const Route = createFileRoute('/dashboard/settings')({
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <PagePlaceholder
      title="Ajustes"
      description="Perfil, cambio de contraseña y borrado de la cuenta."
    />
  );
}
