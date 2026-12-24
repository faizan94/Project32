import type { ChangePoint, ReviewState } from '@p32/core';
import clsx from 'clsx';
import { useEffect, useRef } from 'react';
import { go } from '../../state/place.ts';
import { MarkBadge } from './MarkBadge.tsx';
import { pointMarks } from './marks.ts';
import { useWhoMarked } from './useWhoMarked.ts';

interface PointListProps {
  points: ChangePoint[];
  currentId: string | undefined;
  state: ReviewState;
}

/** The points of the change. Arrow keys move, see useChangeKeys. */
export const PointList = ({ points, currentId, state }: PointListProps) => (
  <ol data-points aria-label="Points" className="space-y-0.5 p-2">
    {points.map((point) => (
      <PointRow key={point.id} point={point} current={point.id === currentId} state={state} />
    ))}
  </ol>
);

interface PointRowProps {
  point: ChangePoint;
  current: boolean;
  state: ReviewState;
}

function PointRow({ point, current, state }: PointRowProps) {
  const engineer = useWhoMarked(point, state);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!current) return;
    ref.current?.scrollIntoView({ block: 'nearest' });
    // The focus goes along while it is in the list, and is left alone elsewhere.
    if (document.activeElement?.closest('[data-points]')) ref.current?.focus();
  }, [current]);
  const isDone = !state.standing.open.includes(point.id);
  return (
    <li>
      <button
        ref={ref}
        type="button"
        aria-current={current}
        tabIndex={current ? 0 : -1}
        onClick={() => go({ pointId: point.id })}
        className={clsx(
          'w-full space-y-1.5 rounded-control border px-3 py-2 text-left transition-colors',
          current ? 'border-accent bg-accent/10' : 'border-transparent hover:bg-hover',
        )}
      >
        <span className={clsx('block [overflow-wrap:anywhere]', isDone && 'text-soft')}>
          {point.text}
        </span>
        <span className="flex flex-wrap gap-1">
          {pointMarks(point, state, engineer).map((mark) => (
            <MarkBadge key={mark.label} mark={mark} />
          ))}
        </span>
      </button>
    </li>
  );
}
