import type { PointEvidence, ReviewState } from '@p32/core';
import { Code, Pencil, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAi } from '../../api/ai.ts';
import { Button, IconButton } from '../../design/Button.tsx';
import { Notice, Working } from '../../design/States.tsx';
import { Slot } from '../../plugins/registry.tsx';
import { cancelStep, draftExamples, useStep } from './draft.ts';
import { ExampleCard } from './ExampleCard.tsx';
import { KindSwitch } from './KindSwitch.tsx';
import { MarkBadge } from './MarkBadge.tsx';
import { guessMark, pointMarks } from './marks.ts';
import { PointFiles } from './PointFiles.tsx';
import { codeToSee } from './points.ts';
import { askPointText } from './questions.ts';
import { RunBar } from './RunBar.tsx';
import { toggleCode, useChangeUi } from './ui.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { NOBODY } from './words.ts';

interface EvidenceProps {
  shown: PointEvidence;
  state: ReviewState;
  actions: ReviewActions;
}

/** Everything one decision rests on, for the open point. */
export function Evidence({ shown, state, actions }: EvidenceProps) {
  const { point, files, examples } = shown;
  const codeOf = useChangeUi((ui) => ui.codeOf);
  const closed = state.review.approval !== undefined;
  const isTool = point.by === 'tool';
  const left = closed ? 0 : codeToSee(shown, state).length;
  const isCodeOpen = codeOf === point.id;
  return (
    <article className="mx-auto max-w-4xl space-y-6 p-5">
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
        <div className="flex flex-wrap items-center gap-1">
          {pointMarks(point, state).map((mark) => (
            <MarkBadge key={mark.label} mark={mark} />
          ))}
          {point.by === 'ai' && <span className="ml-1 text-xs text-faint">Written by the AI.</span>}
        </div>
        {!isTool && !closed && <KindSwitch point={point} actions={actions} />}
        {state.needsEngineer.includes(point.id) && (
          <p className="text-soft">
            This touches a part you marked &quot;Needs an engineer&quot;. The product does not know
            who is one.
          </p>
        )}
      </header>

      <Section title="Examples">
        <RunBar state={state} />
        {examples.length > 0 ? (
          <ul className="space-y-3">
            {examples.map(({ example, outcome }) => (
              <ExampleCard
                key={example.id}
                example={example}
                outcome={outcome}
                actions={actions}
                closed={closed}
              />
            ))}
          </ul>
        ) : (
          <p className="font-medium">{NOBODY}</p>
        )}
        {!closed && <DraftExamples state={state} />}
      </Section>

      {point.worry && (
        <section className="space-y-1.5 rounded-control border border-dashed border-edge-strong p-3">
          <MarkBadge mark={guessMark} />
          <p className="[overflow-wrap:anywhere]">{point.worry}</p>
        </section>
      )}

      <Section title="Files">
        <PointFiles files={files} gaps={state.gaps} />
        {left > 0 && (
          <Notice tone="changed">
            No sentence tells what these files do. Open the code of{' '}
            {left === 1 ? '1 more file' : `${left} more files`} before you accept.
          </Notice>
        )}
        <Button icon={Code} aria-expanded={isCodeOpen} onClick={() => toggleCode(point.id)}>
          {isCodeOpen ? 'Hide code' : 'Show code'}
        </Button>
        {isCodeOpen && <Slot name="code" props={{ paths: point.files }} />}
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

/** The AI writes the examples after the points. Says so, and offers it again when it did not work. */
function DraftExamples({ state }: { state: ReviewState }) {
  const { id, intent, points = [], examples = [] } = state.review;
  const { ready, model } = useAi();
  const { running, error } = useStep('examples', id);
  if (running)
    return (
      <Working label="The AI writes the examples" onCancel={() => cancelStep('examples', id)} />
    );
  const canDraft = ready && intent !== '' && points.some((point) => point.by !== 'tool');
  if (!error && (examples.length > 0 || !canDraft)) return null;
  return (
    <div className="space-y-2">
      {error && <Notice tone="removed">The AI wrote no examples. {error}</Notice>}
      {canDraft && (
        <Button icon={Sparkles} onClick={() => void draftExamples(id, model)}>
          {error ? 'Try again' : 'Write examples with AI'}
        </Button>
      )}
    </div>
  );
}
