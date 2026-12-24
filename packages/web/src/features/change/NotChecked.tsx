import type { FileChange, ReviewState } from '@p32/core';
import { Sparkles } from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import { Notice, Working } from '../../design/States.tsx';
import { cancelStep, goOnWithoutAi, useStep } from './draft.ts';
import { MarkBadge } from './MarkBadge.tsx';
import { notCoveredMark } from './marks.ts';
import { checkChange } from './questions.ts';
import type { ReviewActions } from './useReviewActions.ts';

interface NotCheckedProps {
  state: ReviewState;
  files: FileChange[];
  actions: ReviewActions;
}

/** A change without points: the AI reads it, did not answer, or was never asked. */
export function NotChecked({ state, files, actions }: NotCheckedProps) {
  const { review } = state;
  const { ready, reason, model } = useAi();
  const { running, error } = useStep('points', review.id);
  if (running)
    return (
      <div className="mx-auto w-full max-w-md pt-[20vh]">
        <Working
          label={`The AI reads ${plural(files.length, 'file')}`}
          onCancel={() => cancelStep('points', review.id)}
        />
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 pt-[12vh]">
      <h2 className="text-title font-semibold">Not checked yet</h2>
      {error && <Notice tone="removed">The AI did not answer. {error}</Notice>}
      {!ready && reason && <AiOff reason={reason} />}
      <div className="flex flex-wrap gap-2">
        {ready && (
          <Button
            icon={Sparkles}
            variant="primary"
            onClick={() => void checkChange(actions, review, model)}
          >
            {error ? 'Try again' : 'Check this change'}
          </Button>
        )}
        <Button onClick={() => void goOnWithoutAi(review.id)}>Go on without AI</Button>
      </div>
      <p className="text-soft">
        The AI turns the change into a few sentences about what is different, with examples. You
        decide on each one.
      </p>
      <MarkBadge mark={notCoveredMark} />
      <ul className="space-y-1">
        {files.map(({ path }) => (
          <li key={path} className="[overflow-wrap:anywhere]">
            {path}
          </li>
        ))}
      </ul>
    </div>
  );
}
