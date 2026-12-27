import type { ComplaintStatus, Priority } from '@civictrack/shared';
import { CircleAlert, CircleCheck, CircleDot, CircleX, Clock, Eye, RotateCcw, UserCheck, Wrench, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

const tones = {
  neutral: 'bg-paper text-muted border-line',
  info: 'bg-tint text-accent border-accent/20',
  success: 'bg-teal-50 text-teal-800 border-teal-600/25',
  warn: 'bg-warn-50 text-warn-700 border-warn-700/25',
  danger: 'bg-danger-50 text-danger-700 border-danger-700/25',
};
type Tone = keyof typeof tones;

export const Badge = ({ tone = 'neutral', icon: Icon, children }: { tone?: Tone; icon?: LucideIcon; children: ReactNode }) => (
  <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium', tones[tone])}>
    {Icon && <Icon aria-hidden className="size-3.5" />}
    {children}
  </span>
);

// Icon plus text, so status never depends on colour alone.
const statuses: Record<ComplaintStatus, [string, Tone, LucideIcon]> = {
  submitted: ['Submitted', 'neutral', Clock],
  under_review: ['Under review', 'info', Eye],
  rejected: ['Rejected', 'danger', CircleX],
  assigned: ['Assigned', 'info', UserCheck],
  in_progress: ['In progress', 'warn', Wrench],
  resolved: ['Resolved', 'success', CircleCheck],
  closed: ['Closed', 'neutral', CircleCheck],
  reopened: ['Reopened', 'warn', RotateCcw],
};

export const StatusBadge = ({ status }: { status: ComplaintStatus }) => {
  const [label, tone, icon] = statuses[status];
  return <Badge tone={tone} icon={icon}>{label}</Badge>;
};

const priorities: Record<Priority, [string, Tone, LucideIcon]> = {
  low: ['Low', 'neutral', CircleDot],
  medium: ['Medium', 'info', CircleDot],
  high: ['High', 'warn', CircleAlert],
  critical: ['Critical', 'danger', CircleAlert],
};

export const PriorityBadge = ({ priority }: { priority: Priority }) => {
  const [label, tone, icon] = priorities[priority];
  return <Badge tone={tone} icon={icon}>{label}</Badge>;
};
