import {
  type ChangePoint,
  type GonePoint,
  type PointGroup,
  type ReviewState,
  VERDICT_WORDS,
} from '@p32/core';
import clsx from 'clsx';
import { useEffect, useRef } from 'react';
import { go } from '../../state/place.ts';
import { Facts } from './Facts.tsx';
import { MarkBadge } from './MarkBadge.tsx';
import { decisionMark } from './marks.ts';
import { groupedPoints } from './points.ts';
import { factsOf, GROUP_FACT, GROUP_TITLES } from './words.ts';

interface PointListProps {
  points: ChangePoint[];
  currentId: string | undefined;
  state: ReviewState;
}

/** The points under what is known about them, worst first. Arrow keys move, see useChangeKeys. */
export const PointList = ({ points, currentId, state }: PointListProps) => (
  <div data-points className="space-y-3 p-2">
    {groupedPoints(points, state).map(({ group, points: rows }) => (
      <section key={group} aria-label={GROUP_TITLES[group]}>
        <h2 className="px-3 pb-1 text-xs font-semibold text-faint">
          {GROUP_TITLES[group]} <span className="font-normal">{rows.length}</span>
        </h2>
        <ol className="space-y-0.5">
          {rows.map((point) => (
            <PointRow
              key={point.id}
              point={point}
              group={group}
              current={point.id === currentId}
              state={state}
            />
          ))}
        </ol>
      </section>
    ))}
    <Gone gone={state.review.gone ?? []} />
  </div>
);

interface PointRowProps {
  point: ChangePoint;
  group: PointGroup;
  current: boolean;
  state: ReviewState;
}

function PointRow({ point, group, current, state }: PointRowProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!current) return;
    ref.current?.scrollIntoView({ block: 'nearest' });
    // The focus goes along while it is in the list, and is left alone elsewhere.
    if (document.activeElement?.closest('[data-points]')) ref.current?.focus();
  }, [current]);
  const mark = decisionMark(point, state);
  // The heading says it already. Of a guess only "AI guess" stays, so it never reads as a fact.
  const facts = factsOf(point, state).flatMap((fact) =>
    fact.text !== GROUP_FACT[group] ? [fact] : fact.guess ? [{ text: 'AI guess' }] : [],
  );
  return (
    <li>
      <button
        ref={ref}
        type="button"
        aria-current={current}
        tabIndex={current ? 0 : -1}
        onClick={() => go({ pointId: point.id })}
        className={clsx(
          'w-full space-y-1 rounded-control border px-3 py-2 text-left transition-colors',
          current ? 'border-accent bg-accent/10' : 'border-transparent hover:bg-hover',
        )}
      >
        <span
          className={clsx(
            'block [overflow-wrap:anywhere]',
            !state.standing.open.includes(point.id) && 'text-soft',
          )}
        >
          {point.text}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {mark && <MarkBadge mark={mark} />}
          <Facts facts={facts} />
        </span>
      </button>
    </li>
  );
}

/** Points the person decided that a new reading of the AI did not bring back. */
function Gone({ gone }: { gone: GonePoint[] }) {
  if (gone.length === 0) return null;
  return (
    <section aria-label="No longer in the change" className="px-3 pb-2 text-xs text-soft">
      <h2 className="pb-1 font-semibold text-faint">
        No longer in the change <span className="font-normal">{gone.length}</span>
      </h2>
      <ul className="space-y-1.5">
        {gone.map(({ text, decision }) => (
          <li key={`${decision.at} ${text}`} className="[overflow-wrap:anywhere]">
            {text} <span className="text-faint">You said: {VERDICT_WORDS[decision.verdict]}.</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
