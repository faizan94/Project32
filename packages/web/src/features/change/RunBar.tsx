import type { ReviewState } from '@p32/core';
import { Play } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import { Notice, Working } from '../../design/States.tsx';
import { cancelStep, runExamples, useStep } from './draft.ts';
import { RUN_NOTE } from './words.ts';

/** The only button that runs code of the project. What that means stands next to it. */
export function RunBar({ state }: { state: ReviewState }) {
  const { review, outcomes } = state;
  const { running, error } = useStep('runs', review.id);
  const examples = review.examples ?? [];
  if (review.approval || examples.length === 0) return null;
  const tried = examples.some(({ id }) => outcomes[id]?.head);
  // It runs the examples of every point, so the count is the one of the whole change.
  const all =
    examples.length === 1 ? 'the one example' : `all ${plural(examples.length, 'example')}`;
  return (
    <div className="space-y-2">
      {running ? (
        <Working label={`Running ${all}`} onCancel={() => cancelStep('runs', review.id)} />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button
            icon={Play}
            variant={tried ? 'soft' : 'primary'}
            onClick={() => void runExamples(review.id)}
          >
            Run {all}
            {tried && ' again'}
          </Button>
          <p className="min-w-48 flex-1 text-xs text-soft">{RUN_NOTE}</p>
        </div>
      )}
      {error && <Notice tone="removed">The examples were not run. {error}</Notice>}
    </div>
  );
}
