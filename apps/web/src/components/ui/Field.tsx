import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

type FieldProps = { label: string; hint?: string; error?: string };
type ControlProps = { id: string; className: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string };

const Field = ({ label, hint, error, children }: FieldProps & { children: (props: ControlProps) => ReactNode }) => {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': note ? noteId : undefined,
        className: cn(
          'min-h-11 w-full rounded-control border bg-surface px-3 py-2 text-base placeholder:text-muted/70 sm:text-sm',
          error ? 'border-danger-700' : 'border-line',
        ),
      })}
      {note && <p id={noteId} className={cn('text-sm', error ? 'text-danger-700' : 'text-muted')}>{note}</p>}
    </div>
  );
};

export const Input = ({ label, hint, error, ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) => (
  <Field label={label} hint={hint} error={error}>{(c) => <input {...rest} {...c} />}</Field>
);

export const Textarea = ({ label, hint, error, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) => (
  <Field label={label} hint={hint} error={error}>{(c) => <textarea rows={4} {...rest} {...c} />}</Field>
);

export const Select = ({ label, hint, error, children, ...rest }: FieldProps & SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) => (
  <Field label={label} hint={hint} error={error}>{(c) => <select {...rest} {...c}>{children}</select>}</Field>
);
