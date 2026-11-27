import { Badge } from '@/components/ui/badge';
import { useHealth } from '@/hooks/use-health';

export function HealthBadge() {
  const { data, isPending, isError } = useHealth();

  if (isPending) return <Badge variant="outline">API: comprobando…</Badge>;
  if (isError) return <Badge variant="destructive">API: sin conexión</Badge>;

  const ok = data.status === 'ok';
  return (
    <Badge
      variant={ok ? 'secondary' : 'destructive'}
      title={`db: ${data.db} · redis: ${data.redis}`}
      data-testid="health-badge"
    >
      API: {data.status}
    </Badge>
  );
}
