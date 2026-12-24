import { type ChangePoint, kindOf } from '@p32/core';
import { Button } from '../../design/Button.tsx';
import type { ReviewActions } from './useReviewActions.ts';

/** Whether the person asked for this. The AI only guesses it. The person's answer sticks. */
export function KindSwitch({ point, actions }: { point: ChangePoint; actions: ReviewActions }) {
  const { label } = point;
  const kind = kindOf(point);
  const set = (value: 'asked' | 'extra') =>
    actions.editPoint(point.id, { label: label?.kind === value ? null : value });
  return (
    <div role="group" aria-label="Did you ask for this?" className="flex items-center gap-2">
      <p className="text-soft">
        {label
          ? `You said: ${kind === 'asked' ? 'asked for' : 'extra'}.`
          : `AI guess: ${kind === 'asked' ? 'you asked for this' : 'nobody asked for this'}. Is that so?`}
      </p>
      <Button
        aria-pressed={label?.kind === 'asked'}
        variant={label?.kind === 'asked' ? 'primary' : 'soft'}
        disabled={actions.busy}
        onClick={() => set('asked')}
      >
        I asked for it
      </Button>
      <Button
        aria-pressed={label?.kind === 'extra'}
        variant={label?.kind === 'extra' ? 'primary' : 'soft'}
        disabled={actions.busy}
        onClick={() => set('extra')}
      >
        Extra
      </Button>
    </div>
  );
}
