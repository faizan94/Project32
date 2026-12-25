import {
  type Example,
  hasTwoAnswers,
  type Outcome,
  RESULT_WORDS,
  type Value,
  valueText,
} from '@p32/core';
import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../design/Button.tsx';
import { Notice } from '../../design/States.tsx';
import { askShouldBe } from './questions.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { gaveText, shouldBeText } from './words.ts';

interface ExampleCardProps {
  example: Example;
  outcome: Outcome;
  actions: ReviewActions;
  closed: boolean;
}

/** One worked case: what it should be, what it was before, what it is now. */
export function ExampleCard({ example, outcome, actions, closed }: ExampleCardProps) {
  const { given, measure, sentence, sameAsBefore, by, was } = example;
  const { result, why, base, head, expected } = outcome;
  // One that passed needs no reading. It is one line until the person wants more.
  const [open, setOpen] = useState(result !== 'passed');
  const [isTried, setTried] = useState(false);
  const unsure = hasTwoAnswers(example);
  // It ran and gave a value, but nobody knows yet what it should be.
  const word =
    result === 'not tried' && head?.actual !== undefined ? 'not decided' : RESULT_WORDS[result];
  return (
    <li className="rounded-control border border-edge bg-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-2 rounded-control px-3 py-2 text-left hover:bg-hover"
      >
        <ChevronRight
          size={14}
          aria-hidden
          className={clsx('mt-1 shrink-0 text-faint transition-transform', open && 'rotate-90')}
        />
        <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{given}</span>
        <span
          className={clsx(
            'shrink-0 first-letter:uppercase',
            result === 'failed' ? 'font-semibold text-removed' : 'text-soft',
          )}
        >
          {word}
        </span>
      </button>
      {open && (
        <div className="space-y-2.5 px-3 pb-3">
          <dl className="grid grid-cols-3 gap-2">
            <ValueCell
              name="Should be"
              text={shouldBeText(example, expected)}
              guess={by === 'ai' && !sameAsBefore}
            />
            <ValueCell name="Before" {...gaveText(base)} />
            <ValueCell name="Now" {...gaveText(head)} failed={result === 'failed'} />
          </dl>
          <p className="text-xs text-faint [overflow-wrap:anywhere]">
            Measured: {measure}. {sameAsBefore && 'It should be what the old code gave. '}
            From what you asked: &quot;{sentence}&quot;
          </p>
          {by === 'person' && (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-soft">
              You set what it should be.
              {was && !closed && (
                <Button
                  variant="ghost"
                  disabled={actions.busy}
                  onClick={() => actions.resetShouldBe(example.id)}
                >
                  Undo
                </Button>
              )}
            </p>
          )}
          {unsure && !closed && example.blind !== undefined && (
            <TwoAnswers
              answers={[example.expected, example.blind]}
              busy={actions.busy}
              onPick={(value) => actions.setShouldBe(example.id, value)}
            />
          )}
          {result === 'not tried' &&
            !unsure &&
            (head?.problem === undefined ? (
              <p className="text-xs text-soft">{why}</p>
            ) : (
              <Notice tone="changed">{why}</Notice>
            ))}
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" aria-expanded={isTried} onClick={() => setTried(!isTried)}>
              How it was tried
            </Button>
            {!closed && !unsure && (
              <Button
                variant="ghost"
                disabled={actions.busy}
                onClick={() => void askShouldBe(actions, example, expected)}
              >
                Change what it should be
              </Button>
            )}
          </div>
          {isTried && <Tried script={example.script} before={base?.output} now={head?.output} />}
        </div>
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
        {name}
        {guess && ' (AI guess)'}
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

/** The AI said two things. Only the person can settle that. */
function TwoAnswers({ answers, busy, onPick }: TwoAnswersProps) {
  return (
    <div className="space-y-2 rounded-control border border-dashed border-edge-strong p-3">
      <p>The AI gave two answers for what it should be. Which one is it?</p>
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

interface TriedProps {
  script: string;
  before: string | undefined;
  now: string | undefined;
}

/** The script the AI wrote and what the code printed. For who wants to check the check. */
function Tried({ script, before, now }: TriedProps) {
  const parts = [
    ['The script, written by the AI', script],
    [
      'What the code before printed',
      before === undefined ? 'It was not run.' : before || 'Nothing.',
    ],
    ['What the code now printed', now === undefined ? 'It was not run.' : now || 'Nothing.'],
  ] as const;
  return (
    <div className="space-y-2">
      {parts.map(([title, text]) => (
        <div key={title}>
          <p className="pb-1 text-xs text-faint">{title}</p>
          <pre className="max-h-64 overflow-auto rounded-control border border-edge bg-canvas p-3 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
            {text}
          </pre>
        </div>
      ))}
    </div>
  );
}
