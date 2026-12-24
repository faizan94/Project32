import type { PointEvidence, ReviewState } from '@p32/core';
import { Pencil, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAi } from '../../api/ai.ts';
import { Button, IconButton } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import { Notice, Working } from '../../design/States.tsx';
import { cancelStep, draftExamples, useStep } from './draft.ts';
import { ExampleCard } from './ExampleCard.tsx';
import { KindSwitch } from './KindSwitch.tsx';
import { MarkBadge } from './MarkBadge.tsx';
import { guessMark, pointMarks } from './marks.ts';
import { PointCode } from './PointCode.tsx';
import { PointFiles } from './PointFiles.tsx';
import { codeToSee, isFromBefore, worstFirst } from './points.ts';
import { askPointText, checkChange } from './questions.ts';
import { RunBar } from './RunBar.tsx';
import type { ReviewActions } from './useReviewActions.ts';
import { useWhoMarked } from './useWhoMarked.ts';

interface EvidenceProps {
  shown: PointEvidence;
  state: ReviewState;
  actions: ReviewActions;
}

/** Everything one decision rests on, for the open point. */
export function Evidence({ shown, state, actions }: EvidenceProps) {
  const { point, files, examples } = shown;
  const closed = state.review.approval !== undefined;
  const { partlyRead = [] } = point;
  const isTool = point.by === 'tool';
  const engineer = useWhoMarked(point, state);
  const left = closed ? 0 : codeToSee(shown, state).length;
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
          {pointMarks(point, state, engineer).map((mark) => (
            <MarkBadge key={mark.label} mark={mark} />
          ))}
          {point.by === 'ai' && <span className="ml-1 text-xs text-faint">Written by the AI.</span>}
        </div>
        {!isTool && !closed && <KindSwitch point={point} actions={actions} />}
        {engineer && (
          <p className="text-soft">
            {engineer === 'person'
              ? 'You marked this part "Needs an engineer".'
              : 'AI guess: this part may need an engineer. You did not mark it.'}{' '}
            The product does not know who is one.
          </p>
        )}
        {partlyRead.length > 0 && (
          <Notice tone="changed">The AI read only part of: {partlyRead.join(', ')}</Notice>
        )}
        {isFromBefore(point, state) && <FromBefore state={state} actions={actions} />}
      </header>

      <Section title="Examples">
        <RunBar state={state} />
        {examples.length > 0 ? (
          <ul className="space-y-3">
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
        ) : (
          <p className="font-medium">Nobody checked this.</p>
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
            {isTool ? 'No sentence tells what these files do.' : 'The AI did not read all of this.'}{' '}
            Open the code of {plural(left, 'more file')} before you accept.
          </Notice>
        )}
        <PointCode point={point} />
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

/** Old words must not look as if they were about the change of now. */
function FromBefore({ state, actions }: Pick<EvidenceProps, 'state' | 'actions'>) {
  const { ready, model } = useAi();
  const { running } = useStep('points', state.review.id);
  return (
    <Notice tone="changed">
      <p>
        The AI wrote this point for an earlier version of the code, or of what you wanted. It was
        not written for this one.
      </p>
      {ready && !running && (
        <Button
          icon={Sparkles}
          className="mt-2"
          onClick={() => void checkChange(actions, state.review, model)}
        >
          Draft again
        </Button>
      )}
    </Notice>
  );
}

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
