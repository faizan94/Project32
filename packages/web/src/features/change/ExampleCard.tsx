import { type Example, hasTwoAnswers, type Outcome, type Value } from '@p32/core';
import clsx from 'clsx';
import { useState } from 'react';
import { AiMark } from '../../design/AiMark.tsx';
import { Button } from '../../design/Button.tsx';
import { Notice } from '../../design/States.tsx';
import { MarkBadge } from './MarkBadge.tsx';
import { guessMark, resultMarks } from './marks.ts';
import { askRight } from './questions.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { rightText, gaveText, valueText } from './words.ts';

interface ExampleCardProps {
  example: Example;
  outcome: Outcome;
  actions: ReviewActions;
  closed: boolean;
}

/** One worked case: what is right, what it was before, what it is now. */
export function ExampleCard({ example, outcome, actions, closed }: ExampleCardProps) {
  const { given, measure, sentence, sameAsBefore, by, script, blind } = example;
  const { result, why, base, head, expected } = outcome;
  const [open, setOpen] = useState<'output' | 'script' | null>(null);
  const toggle = (part: 'output' | 'script') => setOpen(open === part ? null : part);
  const unsure = hasTwoAnswers(example);
  const stopped = head?.problem !== undefined;
  return (
    <li className="space-y-2.5 rounded-control border border-edge bg-surface p-3">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{given}</p>
        <MarkBadge mark={resultMarks[result]} />
      </div>
      <dl className="grid grid-cols-3 gap-2">
        <ValueCell
          name="Right"
          text={rightText(example, expected)}
          guess={by === 'ai' && !sameAsBefore}
        />
        <ValueCell name="Before" {...gaveText(base)} />
        <ValueCell name="Now" {...gaveText(head)} failed={result === 'failed'} />
      </dl>
      <p className="text-xs text-faint [overflow-wrap:anywhere]">
        Measured: {measure}. {sameAsBefore && 'Right is what the old code gave. '}
        {by === 'person' && 'You set the right value. '}
        From what you wanted: &quot;{sentence}&quot;
      </p>
      {unsure && !closed && blind !== undefined && (
        <TwoAnswers
          answers={[example.expected, blind]}
          busy={actions.busy}
          onPick={(value) => actions.setRight(example.id, value)}
        />
      )}
      {result === 'not tried' && !unsure && (
        <div>
          {stopped ? (
            <Notice tone="changed">{why}</Notice>
          ) : (
            <p className="text-xs text-soft">{why}</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {(base || head) && (
          <Toggle open={open === 'output'} onClick={() => toggle('output')} what="output" />
        )}
        <Toggle open={open === 'script'} onClick={() => toggle('script')} what="script" />
        {!closed && !unsure && (
          <Button
            variant="ghost"
            disabled={actions.busy}
            onClick={() => void askRight(actions, example, expected)}
          >
            {expected === undefined ? 'Say what is right' : 'Right value is wrong'}
          </Button>
        )}
      </div>
      {open && (
        <pre className="max-h-64 overflow-auto rounded-control border border-edge bg-canvas p-3 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
          {open === 'script'
            ? script
            : `Before:\n${base?.output || 'Nothing was printed.'}\n\nNow:\n${head?.output || 'Nothing was printed.'}`}
        </pre>
      )}
    </li>
  );
}

interface ValueCellProps {
  name: string;
  text: string;
  /** Why there is no value. */
  why?: string;
  /** From the AI, so it can be wrong. */
  guess?: boolean;
  failed?: boolean;
}

function ValueCell({ name, text, why, guess = false, failed = false }: ValueCellProps) {
  return (
    <div
      className={clsx(
        'min-w-0 rounded-control border px-3 py-1.5',
        guess ? 'border-dashed border-edge-strong' : 'border-edge',
        failed && 'border-removed bg-removed/10',
      )}
    >
      <dt className="text-xs text-faint">
        {name} {guess && <AiMark />}
        {guess && 'AI guess'}
      </dt>
      <dd
        className={clsx(
          'max-h-24 overflow-auto font-semibold [overflow-wrap:anywhere]',
          failed && 'text-removed',
        )}
      >
        {text}
        {why && (
          <span className="block text-xs font-normal text-soft first-letter:uppercase">{why}</span>
        )}
      </dd>
    </div>
  );
}

interface TwoAnswersProps {
  answers: [Value, Value];
  busy: boolean;
  onPick: (value: Value) => void;
}

/** The AI said two things are right. Only the person can settle that. */
export function TwoAnswers({ answers, busy, onPick }: TwoAnswersProps) {
  return (
    <div className="space-y-2 rounded-control border border-dashed border-edge-strong p-3">
      <div className="flex flex-wrap items-center gap-2">
        <MarkBadge mark={guessMark} />
        <p>The AI gave two answers for what is right. Which one is it?</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {answers.map((answer) => (
          <Button key={JSON.stringify(answer)} disabled={busy} onClick={() => onPick(answer)}>
            {valueText(answer)}
          </Button>
        ))}
      </div>
    </div>
  );
}

const Toggle = ({ open, onClick, what }: { open: boolean; onClick: () => void; what: string }) => (
  <Button variant="ghost" aria-expanded={open} onClick={onClick}>
    {open ? 'Hide' : 'Show'} {what}
  </Button>
);
