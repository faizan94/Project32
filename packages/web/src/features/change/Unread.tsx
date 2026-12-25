import type { FileChange, ReviewState } from '@p32/core';
import { Sparkles } from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import { Notice, Working } from '../../design/States.tsx';
import { cancelStep, goOnWithoutAi, useStep } from './draft.ts';
import { readChange } from './questions.ts';
import type { ReviewActions } from './useReviewActions.ts';

interface UnreadProps {
  state: ReviewState;
  files: FileChange[];
  actions: ReviewActions;
}

/** A change without points: the AI is reading it, did not answer, or was never asked. */
export function Unread({ state, files, actions }: UnreadProps) {
  const { review } = state;
  const { ready, reason, model } = useAi();
  const { running, error } = useStep('points', review.id);
  if (running)
    return (
      <div className="mx-auto w-full max-w-md px-4 pt-[20vh]">
        <Working
          label={`The AI is reading ${plural(files.length, 'file')}`}
          onCancel={() => cancelStep('points', review.id)}
        />
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 py-[10vh]">
      <h2 className="text-title font-semibold">Nobody has read this change yet</h2>
      {error && <Notice tone="removed">The AI did not answer. {error}</Notice>}
      {!ready && reason && <AiOff reason={reason} />}
      {ready && (
        <p className="text-soft">
          The AI writes what is different now as short points, with examples you can run. You decide
          on each point. The code of this change is sent to Claude to be read.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {ready && (
          <Button
            icon={Sparkles}
            variant="primary"
            onClick={() => void readChange(actions, review, model)}
          >
            {error ? 'Try again' : 'Let the AI read it'}
          </Button>
        )}
        <Button onClick={() => void goOnWithoutAi(review.id)}>Go on without AI</Button>
      </div>
      <h3 className="pt-2 font-semibold text-soft">{plural(files.length, 'changed file')}</h3>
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
