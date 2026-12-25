import type { ReviewState } from '@p32/core';
import { Sparkles } from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import { Notice, Working } from '../../design/States.tsx';
import { cancelStep, useStep } from './draft.ts';
import { readChange } from './questions.ts';
import type { ReviewActions } from './useReviewActions.ts';

interface NewVersionProps {
  state: ReviewState;
  actions: ReviewActions;
}

/** The one step after new code: the AI reads the change again. Says so when it runs code too. */
export function ReadNewVersion({ state, actions }: NewVersionProps) {
  const { ready, reason, model } = useAi();
  const { review } = state;
  const { running } = useStep('points', review.id);
  if (running) return null;
  if (!ready) return reason ? <AiOff reason={reason} /> : null;
  return (
    <div className="space-y-1.5">
      <Button
        icon={Sparkles}
        variant="primary"
        onClick={() => void readChange(actions, review, model)}
      >
        Read the new version
      </Button>
      {(review.runs ?? []).length > 0 && (
        <p className="text-xs">
          The examples run again on your computer, as you allowed for this change before.
        </p>
      )}
    </div>
  );
}

/** Above the points: sentences about older code, and the AI at work on the new one. */
export function NewVersion({ state, actions }: NewVersionProps) {
  const { id, approval } = state.review;
  const { running, error } = useStep('points', id);
  const old = state.outOfDate.length;
  if (running)
    return (
      <div className="p-2 pb-0">
        <Working label="The AI is reading the change" onCancel={() => cancelStep('points', id)} />
      </div>
    );
  if (!error && (old === 0 || approval)) return null;
  return (
    <div className="space-y-2 p-2 pb-0">
      {error && (
        <Notice tone="removed">
          The AI did not answer. These are the points from before. {error}
        </Notice>
      )}
      {old > 0 && !approval && (
        <Notice tone="changed">
          <p className="mb-2">
            The code changed after {plural(old, 'point was', 'points were')} written. What they say
            may not be true any more.
          </p>
          <ReadNewVersion state={state} actions={actions} />
        </Notice>
      )}
    </div>
  );
}
