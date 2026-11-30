import { MoonIcon, SunIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/hooks/use-theme';

export function ThemeToggle() {
  const { resolvedTheme, toggle } = useTheme();
  const label = resolvedTheme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro';

  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={label} title={label}>
      {resolvedTheme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}
