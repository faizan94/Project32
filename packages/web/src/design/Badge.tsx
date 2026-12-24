import clsx from 'clsx';
import type { ReactNode } from 'react';
import { type Tone, toneFill } from './tone.ts';

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={clsx(
        'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-tiny font-medium whitespace-nowrap',
        toneFill[tone],
      )}
    >
      {children}
    </span>
  );
}

/** Lines added and removed, the way git shows them. Nothing for a file that only moved. */
export function LineCounts({ additions, deletions }: { additions: number; deletions: number }) {
  if (additions + deletions === 0) return null;
  return (
    <span className="shrink-0 font-mono text-tiny tabular-nums">
      <span className="text-added">+{additions}</span>{' '}
      <span className="text-removed">-{deletions}</span>
    </span>
  );
}
