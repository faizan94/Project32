import clsx from 'clsx';
import { toneFill, toneText } from '../../design/tone.ts';
import type { PointMark } from './marks.ts';

/** An icon plus a word. What the AI guessed has a dashed edge, what was computed is filled. */
export function MarkBadge({ mark: { icon: Icon, label, tone, guess } }: { mark: PointMark }) {
  return (
    <span
      className={clsx(
        'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-tiny font-medium whitespace-nowrap',
        guess ? `border border-dashed border-edge-strong ${toneText[tone]}` : toneFill[tone],
      )}
    >
      <Icon size={11} aria-hidden />
      {label}
    </span>
  );
}
