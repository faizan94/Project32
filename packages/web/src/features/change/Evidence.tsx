import {
  doubtWord,
  kindOf,
  partOf,
  type PointEvidence,
  type ReviewState,
  VERDICT_WORDS,
} from '@p32/core';
import { Pencil, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAi } from '../../api/ai.ts';
import { Button, IconButton } from '../../design/Button.tsx';
import { Notice, Working } from '../../design/States.tsx';
import { useWorkspace } from '../../state/workspace.ts';
import { cancelStep, useStep } from './draft.ts';
import { ExampleCard } from './ExampleCard.tsx';
import { Facts } from './Facts.tsx';
import { PointCode } from './PointCode.tsx';
import { withoutExamples, worstFirst } from './points.ts';
import { askPointText, checkPoint } from './questions.ts';
import { RunBar } from './RunBar.tsx';
import type { ReviewActions } from './useReviewActions.ts';
import { factsOf, lookAgainText } from './words.ts';

interface EvidenceProps {
  shown: PointEvidence;
  state: ReviewState;
  actions: ReviewActions;
}

const CHECK_WORDS = { deleted: 'deleted', changed: 'changed', moved: 'only moved' };

/** Everything one decision rests on, for the open point. What is worst stands first. */
export function Evidence({ shown, state, actions }: EvidenceProps) {
  const { point, files, examples, checks = [] } = shown;
  const closed = state.review.approval !== undefined;
  const isTool = point.by === 'tool';
  const { partlyRead = [], decision, was } = point;
  const isReopened = decision !== undefined && state.standing.open.includes(point.id);
  return (
    <article className="mx-auto max-w-4xl space-y-5 p-5">
      <header className="space-y-2">
        <div className="flex items-start gap-1">
          <h2 className="min-w-0 flex-1 text-title font-semibold [overflow-wrap:anywhere]">
            {point.text}
          </h2>
          {!closed && !isTool && (
            <IconButton
              icon={Pencil}
              label="Say it in your own words"
              onClick={() => void askPointText(actions, shown)}
            />
          )}
        </div>
        <p>
          <Facts facts={factsOf(point, state)} />
          {point.by === 'ai' && <span className="text-xs text-faint"> · Written by the AI</span>}
        </p>
      </header>

      {state.outOfDate.includes(point.id) && !closed && (
        <Notice tone="changed">Out of date: the code changed after this was written.</Notice>
      )}
      {isReopened && !closed && (
        <Notice tone="changed">
          {lookAgainText(state.reopened[point.id])} You had said: {VERDICT_WORDS[decision.verdict]}.
        </Notice>
      )}
      {was && (
        <p className="text-soft [overflow-wrap:anywhere]">
          This takes the place of a point you decided: &quot;{was.text}&quot; You had said:{' '}
          {VERDICT_WORDS[was.decision.verdict]}.
        </p>
      )}

      {point.worry && (
        <section className="space-y-1.5 rounded-control border border-dashed border-edge-strong p-3">
          <h3 className="text-xs font-semibold text-soft">{doubtWord(point)} (AI guess)</h3>
          <p className="[overflow-wrap:anywhere]">{point.worry}</p>
          {point.breaks && (
            <p className="text-soft [overflow-wrap:anywhere]">
              You asked: &quot;{point.breaks}&quot;
            </p>
          )}
        </section>
      )}
      {!isTool && <Asked shown={shown} closed={closed} actions={actions} />}
      {partlyRead.length > 0 && (
        <Notice tone="changed">
          The AI read these files only in part: {partlyRead.join(', ')}
        </Notice>
      )}
      {state.needsEngineer.includes(point.id) && (
        <p className="text-soft">This is in a part you marked for an engineer.</p>
      )}

      {checks.length > 0 && (
        <Section title="Existing checks in this change">
          <ul className="space-y-1.5">
            {checks.map(({ path, change, gone }) => (
              <li key={path} className="[overflow-wrap:anywhere]">
                {path}{' '}
                <span className={change === 'moved' ? 'text-soft' : 'font-medium text-removed'}>
                  {CHECK_WORDS[change]}
                </span>
                {gone.length > 0 && (
                  <span className="block text-xs text-soft">Taken out: {gone.join(', ')}</span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!isTool && (
        <Section title="Examples">
          {examples.length > 0 ? (
            <>
              <RunBar state={state} />
              <ul className="space-y-2">
                {worstFirst(shown).map(({ example, outcome }) => (
                  <ExampleCard
                    key={example.id}
                    example={example}
                    outcome={outcome}
                    actions={actions}
                    closed={closed}
                  />
                ))}
              </ul>
            </>
          ) : (
            <p className="font-medium">Not checked. No example was tried for this point.</p>
          )}
          {!closed && <CheckThis shown={shown} state={state} actions={actions} />}
        </Section>
      )}

      <Section title="What changed">
        <PartsChanged paths={point.files} />
        <PointCode point={point} files={files} gaps={state.gaps} />
      </Section>
    </article>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-3">
    <h3 className="font-semibold text-soft">{title}</h3>
    {children}
  </section>
);

interface AskedProps {
  shown: PointEvidence;
  closed: boolean;
  actions: ReviewActions;
}

/** Only the person knows what they asked for. One click says so, and one takes it back. */
function Asked({ shown: { point }, closed, actions }: AskedProps) {
  const { label } = point;
  if (!label && point.kind !== 'extra') return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {label
        ? `You said you ${kindOf(point) === 'asked' ? 'asked' : 'did not ask'} for this.`
        : 'The AI thinks you did not ask for this.'}
      {!closed && (
        <Button
          variant={label ? 'ghost' : 'soft'}
          disabled={actions.busy}
          onClick={() => actions.editPoint(point.id, { label: label ? null : 'asked' })}
        >
          {label ? 'Undo' : 'I asked for this'}
        </Button>
      )}
    </p>
  );
}

/** The AI writes examples for this point, when it has none or when they gave no result. */
function CheckThis({ shown: { point, examples }, state, actions }: EvidenceProps) {
  const { review } = state;
  const { ready, model } = useAi();
  const { running, error } = useStep('examples', review.id);
  if (running)
    return (
      <Working
        label="The AI is writing examples"
        onCancel={() => cancelStep('examples', review.id)}
      />
    );
  const isStuck = examples.some(({ outcome }) => outcome.head?.problem !== undefined);
  if (!ready || (examples.length > 0 && !isStuck)) return error ? <Failure error={error} /> : null;
  // With more than this point unchecked, one click checks them all.
  const isMany = examples.length === 0 && withoutExamples(state).length > 1;
  return (
    <div className="space-y-2">
      {error && <Failure error={error} />}
      <div className="flex flex-wrap gap-2">
        {isMany && (
          <Button icon={Sparkles} onClick={() => void checkPoint(actions, review, model)}>
            Check every point without examples
          </Button>
        )}
        <Button
          icon={Sparkles}
          variant={isMany ? 'ghost' : 'soft'}
          onClick={() => void checkPoint(actions, review, model, point.id)}
        >
          {examples.length > 0 ? 'Let the AI write these again' : 'Check this'}
        </Button>
      </div>
    </div>
  );
}

const Failure = ({ error }: { error: string }) => (
  <Notice tone="removed">The AI wrote no examples. {error}</Notice>
);

/** The parts of the product this point is in, by the names the person knows. */
function PartsChanged({ paths }: { paths: string[] }) {
  const { parts } = useWorkspace();
  const names = [...new Set(paths.flatMap((path) => partOf(parts, path)?.title ?? []))];
  if (names.length === 0) return null;
  return <p className="[overflow-wrap:anywhere]">Parts changed: {names.join(', ')}</p>;
}
