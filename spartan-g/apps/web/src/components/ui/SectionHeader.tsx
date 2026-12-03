import type { ReactNode } from "react";

export function SectionHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="section-header flex flex-wrap items-start justify-between gap-4">
    <div><h2 className="font-[family-name:var(--font-heading)] text-xl font-medium text-[var(--color-text)]">{title}</h2>
      {description && <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{description}</p>}</div>
    {action && <div>{action}</div>}
  </div>;
}
