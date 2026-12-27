import { Check } from 'lucide-react';
import { cn } from '../../lib/cn';

const STAGES = ['Report', 'Register', 'Review', 'Assign', 'Resolve', 'Verify', 'Close'];

/** CivicTrack's signature element: where a grievance is on its way to being closed. */
export const LifecycleRail = ({ current }: { current: number }) => (
  <ol aria-label="Complaint lifecycle" className="flex flex-col sm:flex-row">
    {STAGES.map((stage, index) => {
      const done = index < current;
      const active = index === current;
      return (
        <li key={stage} aria-current={active ? 'step' : undefined}
          className="relative flex min-h-10 gap-3 sm:min-h-0 sm:flex-1 sm:flex-col sm:items-center sm:gap-2">
          {index < STAGES.length - 1 && (
            <span aria-hidden className={cn(
              'absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5 sm:left-[calc(50%+12px)] sm:top-[11px] sm:h-0.5 sm:w-[calc(100%-24px)]',
              done ? 'bg-teal-600' : 'bg-line',
            )} />
          )}
          <span aria-hidden className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2',
            done && 'border-teal-600 bg-teal-600 text-white',
            active && 'border-accent bg-surface ring-4 ring-civic-100',
            !done && !active && 'border-line bg-surface')}>
            {done && <Check className="size-3.5" />}
            {active && <span className="size-2 rounded-full bg-accent" />}
          </span>
          <span className={cn('text-sm', active ? 'font-semibold text-accent' : 'text-muted')}>
            {stage}{done && <span className="sr-only">, done</span>}
          </span>
        </li>
      );
    })}
  </ol>
);
