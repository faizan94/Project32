import { type ChangePoint, kindOf } from '@p32/core';
import { Button } from '../../design/Button.tsx';
import type { ReviewActions } from './useReviewActions.ts';

const CHOICES = [
  ['asked', 'I asked for it'],
  ['extra', 'Extra'],
] as const;

/** Whether the person asked for this. The AI only guesses it. The person's answer sticks. */
export function KindSwitch({ point, actions }: { point: ChangePoint; actions: ReviewActions }) {
  const { label } = point;
  const kind = kindOf(point);
  return (
    <div role="group" aria-label="Did you ask for this?" className="flex items-center gap-2">
      <p className="text-soft">
        {label
          ? `You said: ${kind === 'asked' ? 'asked for' : 'extra'}.`
          : `AI guess: ${kind === 'asked' ? 'you asked for this' : 'nobody asked for this'}. Is that so?`}
      </p>
      {CHOICES.map(([value, text]) => {
        const chosen = label?.kind === value;
        return (
          <Button
            key={value}
            aria-pressed={chosen}
            variant={chosen ? 'primary' : 'soft'}
            disabled={actions.busy}
            // The same button again takes the answer back.
            onClick={() => actions.editPoint(point.id, { label: chosen ? null : value })}
          >
            {text}
          </Button>
        );
      })}
    </div>
  );
}
