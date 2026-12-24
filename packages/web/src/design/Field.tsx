import clsx from 'clsx';
import type {
  ComponentProps,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

const control =
  'w-full rounded-control border border-edge bg-canvas px-2.5 text-ink transition-colors placeholder:text-faint hover:border-edge-strong focus:border-accent focus:outline-none disabled:opacity-50';

export function Input({ className, ...rest }: ComponentProps<'input'>) {
  return <input className={clsx(control, 'h-8', className)} {...rest} />;
}

/** Ctrl+Enter (Cmd+Enter on a Mac) sends the form it is in. */
export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={clsx(control, 'resize-none py-2', className)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
          event.currentTarget.form?.requestSubmit();
      }}
      {...rest}
    />
  );
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={clsx(control, 'h-8', className)} {...rest} />;
}

/** Says how much room is left, only when the text comes close to the limit. */
export function RoomLeft({ text, max }: { text: string; max: number }) {
  if (text.length < max * 0.9) return null;
  const left = max - text.length;
  return (
    <span role="status" className="block text-xs text-changed">
      {left > 0
        ? `${left.toLocaleString('en')} characters left`
        : `This is the limit of ${max.toLocaleString('en')} characters. Text after it is cut off.`}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block font-medium text-soft">{label}</span>
      {children}
      {hint && <span className="block text-xs text-faint">{hint}</span>}
    </label>
  );
}
