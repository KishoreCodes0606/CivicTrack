import { Camera, ChevronLeft, ChevronRight, Star, X, type LucideIcon } from 'lucide-react';
import { animate, motion } from 'motion/react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '../../lib/cn';
import { readImage } from '../../lib/format';
import { Button } from './Button';
import { Card } from './Card';
import { useToast } from './Toast';

export const PageHeader = ({ title, description, action }: { title: string; description?: string; action?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1>{title}</h1>{description && <p className="mt-1 text-muted">{description}</p>}</div>
    {action && <div className="no-print flex flex-wrap gap-2">{action}</div>}
  </div>
);

const Count = ({ value }: { value: number }) => {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const controls = animate(0, value, { duration: 0.8, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [value]);
  return <><span aria-hidden>{shown}</span><span className="sr-only">{value}</span></>;
};

export type Stat = { label: string; value: number | string; icon: LucideIcon; to?: string; alert?: boolean };

export const Stats = ({ items }: { items: Stat[] }) => (
  <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
    {items.map(({ label, value, icon: Icon, to, alert }, i) => {
      const body = (
        <Card className={cn('h-full', to && 'lift', alert && value !== 0 && 'border-danger-700/50')}>
          <Icon aria-hidden className={cn('size-5', alert && value !== 0 ? 'text-danger-700' : 'text-teal-600')} />
          <p className="mt-3 font-display text-3xl font-bold tabular-nums">{typeof value === 'number' ? <Count value={value} /> : value}</p>
          <p className="text-sm text-muted">{label}</p>
        </Card>
      );
      return (
        <motion.div key={label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
          {to ? <Link to={to} className="block h-full rounded-panel">{body}</Link> : body}
        </motion.div>
      );
    })}
  </div>
);

export const Pagination = ({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) =>
  pages <= 1 ? null : (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-end gap-3 text-sm">
      <span className="text-muted">Page {page} of {pages}</span>
      <Button variant="secondary" size="sm" aria-label="Previous page" disabled={page === 1} onClick={() => onChange(page - 1)}><ChevronLeft aria-hidden className="size-4" /></Button>
      <Button variant="secondary" size="sm" aria-label="Next page" disabled={page === pages} onClick={() => onChange(page + 1)}><ChevronRight aria-hidden className="size-4" /></Button>
    </nav>
  );

export const PhotoInput = ({ label, photos, onChange, max = 5 }: { label: string; photos: string[]; onChange: (p: string[]) => void; max?: number }) => {
  const id = useId();
  const toast = useToast();
  const add = async (files: FileList) => {
    const next = [...photos];
    for (const file of Array.from(files).slice(0, max - photos.length)) {
      try { next.push(await readImage(file)); } catch (error) { toast((error as Error).message, true); }
    }
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-3">
        {photos.map((src, i) => (
          <div key={i} className="relative">
            <img src={src} alt={`Attachment ${i + 1}`} className="size-24 rounded-control border border-line object-cover" />
            <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(photos.filter((_, x) => x !== i))}
              className="absolute -right-2 -top-2 grid size-7 cursor-pointer place-items-center rounded-full bg-ink text-surface"><X aria-hidden className="size-4" /></button>
          </div>
        ))}
        {photos.length < max && (
          <label htmlFor={id} className="grid size-24 cursor-pointer place-items-center rounded-control border-2 border-dashed border-line text-muted hover:border-civic-500 focus-within:border-civic-500">
            <span className="flex flex-col items-center gap-1 text-xs"><Camera aria-hidden className="size-5" />Add photo</span>
            <input id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only"
              onChange={(e) => { if (e.target.files) void add(e.target.files); e.target.value = ''; }} />
          </label>
        )}
      </div>
    </div>
  );
};

export const Stars = ({ value, onChange }: { value: number; onChange?: (v: number) => void }) => (
  <div role={onChange ? 'radiogroup' : 'img'} aria-label={onChange ? 'Rating' : `${value} out of 5 stars`} className="flex gap-1">
    {[1, 2, 3, 4, 5].map((n) => {
      const icon = <Star aria-hidden className={cn('size-6', n <= value ? 'fill-signal text-signal' : 'text-line')} />;
      return onChange
        ? <motion.button key={n} type="button" whileTap={{ scale: 1.4 }} role="radio" aria-checked={n === value} aria-label={`${n} stars`} onClick={() => onChange(n)} className="grid size-11 cursor-pointer place-items-center">{icon}</motion.button>
        : <span key={n}>{icon}</span>;
    })}
  </div>
);

export const Gallery = ({ photos, label }: { photos: string[]; label: string }) => photos.length === 0 ? null : (
  <div className="flex flex-wrap gap-3">
    {photos.map((src, i) => <img key={i} src={src} alt={`${label} ${i + 1}`} className="h-40 rounded-control border border-line object-cover" />)}
  </div>
);
