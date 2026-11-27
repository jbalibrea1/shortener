import type { ReactNode } from 'react';

type PagePlaceholderProps = {
  title: string;
  description: string;
  children?: ReactNode;
};

/** Phase 0 scaffolding: heading + description until the real feature lands. */
export function PagePlaceholder({ title, description, children }: PagePlaceholderProps) {
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{description}</p>
      {children}
    </section>
  );
}
