import type { ButtonHTMLAttributes, Ref } from 'react';
import { cn } from '../../lib/cn';
import { Spinner } from './Spinner';

const variants = {
  primary: 'bg-civic-900 text-white hover:bg-civic-700',
  secondary: 'border border-line bg-surface text-ink hover:bg-tint',
  success: 'bg-teal-600 text-white hover:bg-teal-800',
  danger: 'bg-danger-700 text-white hover:brightness-90',
  ghost: 'text-accent hover:bg-tint',
};
// Touch targets stay at least 44px tall on phones.
const sizes = { sm: 'min-h-11 px-3 text-sm sm:min-h-9', md: 'min-h-11 px-4 text-sm', lg: 'min-h-12 px-5 text-base' };

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export const Button = ({ variant = 'primary', size = 'md', loading, disabled, className, children, ...rest }: Props) => (
  <button
    type="button"
    {...rest}
    disabled={disabled || loading}
    aria-busy={loading || undefined}
    className={cn(
      'inline-flex cursor-pointer items-center justify-center gap-2 rounded-control font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
      variants[variant], sizes[size], className,
    )}
  >
    {loading && <Spinner />}
    {children}
  </button>
);
