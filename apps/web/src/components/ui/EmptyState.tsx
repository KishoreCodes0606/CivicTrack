import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export const EmptyState = ({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 rounded-panel border border-dashed border-line bg-surface px-4 py-10 text-center">
    <Icon aria-hidden className="size-8 text-civic-500" />
    <h3>{title}</h3>
    <p className="max-w-sm text-sm text-muted">{description}</p>
    {action}
  </div>
);
