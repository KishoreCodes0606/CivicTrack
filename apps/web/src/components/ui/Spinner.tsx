import { LoaderCircle } from 'lucide-react';
import { cn } from '../../lib/cn';

export const Spinner = ({ label, className }: { label?: string; className?: string }) => (
  <span role={label ? 'status' : undefined} className="inline-flex items-center gap-2">
    <LoaderCircle aria-hidden className={cn('size-4 animate-spin', className)} />
    {label}
  </span>
);
