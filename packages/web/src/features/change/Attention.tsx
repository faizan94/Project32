import type { ReviewState } from '@p32/core';
import { TriangleAlert } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { Notice } from '../../design/States.tsx';
import { refName } from './refNames.ts';
import { useRefContext } from './useRefContext.ts';
import type { ReviewActions } from './useReviewActions.ts';

/** What the person must know before deciding. Stays in sight above the decision. */
export function Attention({ state, actions }: { state: ReviewState; actions: ReviewActions }) {
  const context = useRefContext();
  const { baseMoved, recordProblem, review } = state;
  const warnings = [...state.warnings, ...(recordProblem ? [recordProblem] : [])];
  if (!baseMoved && warnings.length === 0) return null;
  return (
    <section
      aria-label="Before you decide"
      className="max-h-1/3 shrink-0 space-y-2 overflow-auto border-t border-edge px-4 py-3"
    >
      {baseMoved && (
        <Notice tone="changed">
          <p className="font-semibold">
            {refName(review.base.ref, context)} has moved since this started.
          </p>
          <p>
            You still see the comparison with its old state. With the new one, files may join or
            leave this change. Pick one, then you can sign off.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button disabled={actions.busy} onClick={() => actions.moveBase(baseMoved.to)}>
              Compare with the new state
            </Button>
            <Button disabled={actions.busy} onClick={() => actions.moveBase(baseMoved.from)}>
              Stay with the old state
            </Button>
          </div>
        </Notice>
      )}
      {warnings.length > 0 && (
        <ul className="space-y-1.5 text-xs text-changed">
          {warnings.map((warning) => (
            <li key={warning} className="flex gap-2">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{warning}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
