import { PlusIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useCreateTag, useTags } from '@/domains/links/tags.queries';
import { TAG_COLORS, type TagColor } from '@/domains/links/tags.shared';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';

const COLOR_DOTS: Record<TagColor, string> = {
  slate: 'bg-slate-500',
  blue: 'bg-blue-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  violet: 'bg-violet-500',
};

export function TagSelector({
  selectedIds,
  onChange,
}: {
  selectedIds: readonly string[];
  onChange: (nextIds: string[]) => void;
}) {
  const { data: tags = [] } = useTags();
  const createTag = useCreateTag();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagColor>('blue');

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) onChange(selectedIds.filter((item) => item !== id));
    else onChange([...selectedIds, id]);
  };

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const created = await createTag.mutateAsync({ name: trimmed, color });
      onChange([...selectedIds, created.id]);
      setName('');
      setAdding(false);
    } catch (error) {
      toast.error(errorMessage(error, 'No se pudo crear la etiqueta.'));
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((tag) => {
          const active = selectedIds.includes(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(tag.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                active
                  ? 'border-primary bg-primary/10 font-medium text-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              <span
                className={cn('size-2 rounded-full', COLOR_DOTS[tag.color])}
                aria-hidden="true"
              />
              {tag.name}
            </button>
          );
        })}
        {!adding && (
          <Button type="button" variant="ghost" size="xs" onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            Nueva etiqueta
          </Button>
        )}
      </div>

      {adding && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
          <Input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre (ej. Redes)"
            maxLength={32}
            className="h-8 min-w-32 flex-1 text-sm"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleCreate();
              }
            }}
          />
          <div className="flex items-center gap-1">
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cn(
                  'size-4 rounded-full',
                  COLOR_DOTS[c],
                  color === c && 'ring-2 ring-ring ring-offset-1 ring-offset-background',
                )}
              />
            ))}
          </div>
          <Button
            type="button"
            size="xs"
            disabled={createTag.isPending || !name.trim()}
            onClick={() => void handleCreate()}
          >
            {createTag.isPending && <Spinner data-icon="inline-start" />}
            Añadir
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Cancelar nueva etiqueta"
            onClick={() => setAdding(false)}
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
