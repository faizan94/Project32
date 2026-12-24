import clsx from 'clsx';
import { LoaderCircle } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from './Button.tsx';
import { type Tone, toneFill } from './tone.ts';

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-8 text-faint">
      <LoaderCircle size={15} className="animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-72 flex-col items-center gap-2 px-4 py-10 text-center text-faint">
      <p className="font-medium text-soft">{title}</p>
      {children}
    </div>
  );
}

export function Notice({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === 'removed' ? 'alert' : undefined}
      className={clsx('rounded-control px-3 py-2 [overflow-wrap:anywhere]', toneFill[tone])}
    >
      {children}
    </div>
  );
}

export function Failed({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="space-y-2 p-4">
      <Notice tone="removed">{error}</Notice>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** Shown while the AI works. Counts seconds so a long wait does not look frozen. */
export function Working({ label, onCancel }: { label: string; onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-control bg-hover px-3 py-1.5 text-soft"
    >
      <LoaderCircle size={14} className="animate-spin text-accent" aria-hidden />
      <span className="flex-1">{label}</span>
      <span aria-hidden className="text-faint tabular-nums">
        {seconds}s
      </span>
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
