import type { ReviewState } from '@p32/core';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Empty, Failed, Loading, Notice, Working } from '../../design/States.tsx';
import { correctPlace, usePlace } from '../../state/place.ts';
import { type CurrentReview, useWorkspace } from '../../state/workspace.ts';
import { Attention } from './Attention.tsx';
import { ChangeHeader } from './ChangeHeader.tsx';
import { DecisionBar } from './DecisionBar.tsx';
import { cancelStep, useStep } from './draft.ts';
import { Evidence } from './Evidence.tsx';
import { MapStrip } from './MapStrip.tsx';
import { NotChecked } from './NotChecked.tsx';
import { PointList } from './PointList.tsx';
import { RecordView } from './RecordDialog.tsx';
import { SignBar } from './SignBar.tsx';
import { useChangeKeys } from './useChangeKeys.ts';
import { useCurrentPoint } from './useCurrentPoint.ts';
import { type ReviewActions, useReviewActions } from './useReviewActions.ts';

/** The page of one change: its points on the left, what one rests on in the middle. */
export function ChangeScreen() {
  const { review } = useWorkspace();
  const actions = useReviewActions(review?.state.review.id ?? '');
  if (!review) return null;
  const { state, diff } = review;
  if (state.review.points && diff.files.length > 0)
    return <Points current={review} actions={actions} />;
  return <WithoutPoints current={review} actions={actions} />;
}

interface PageProps {
  current: CurrentReview;
  actions: ReviewActions;
}

function Points({ current: { state, diff }, actions }: PageProps) {
  const current = useCurrentPoint(state, actions);
  const { points, point, shown, error, retry } = current;
  useChangeKeys(current);
  // The place always names the open point, so a new result cannot move the person to another one.
  const pointId = point?.id ?? null;
  const placed = usePlace((place) => place.pointId);
  useEffect(() => {
    if (pointId !== placed) correctPlace({ pointId });
  }, [pointId, placed]);
  return (
    <Page
      state={state}
      total={diff.files.length}
      actions={actions}
      side={
        <>
          <Redraft state={state} />
          <PointList points={points} currentId={point?.id} state={state} />
        </>
      }
    >
      <div
        key={point?.id}
        data-evidence
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-auto outline-none"
      >
        {shown && <Evidence shown={shown} state={state} actions={actions} />}
        {!shown && error && <Failed error={error} onRetry={retry} />}
        {!shown && !error && <Loading label="Reading this point" />}
      </div>
      <MapStrip shown={shown} />
      <DecisionBar current={current} state={state} busy={actions.busy} />
    </Page>
  );
}

/** An empty change, one that was never checked, or an old closed one that only has its record. */
function WithoutPoints({ current: { state, diff }, actions }: PageProps) {
  useChangeKeys(null);
  const { files } = diff;
  return (
    <Page state={state} total={files.length} actions={actions}>
      <div data-evidence tabIndex={-1} className="min-h-0 flex-1 overflow-auto outline-none">
        {state.review.approval ? (
          <div className="mx-auto max-w-4xl p-5">
            <RecordView reviewId={state.review.id} />
          </div>
        ) : files.length === 0 ? (
          <Empty title="Nothing changed." />
        ) : (
          <NotChecked state={state} files={files} actions={actions} />
        )}
      </div>
    </Page>
  );
}

interface FrameProps {
  state: ReviewState;
  total: number;
  actions: ReviewActions;
  side?: ReactNode;
  children: ReactNode;
}

function Page({ state, total, actions, side, children }: FrameProps) {
  return (
    <>
      <aside
        aria-label="Points of this change"
        className="flex w-80 shrink-0 flex-col border-r border-edge bg-surface xl:w-90"
      >
        <ChangeHeader state={state} total={total} actions={actions} />
        <div className="min-h-0 flex-1 overflow-auto">{side}</div>
        <Attention state={state} actions={actions} />
        <SignBar state={state} actions={actions} />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </>
  );
}

/** The AI reads a change again that already has points. */
function Redraft({ state }: { state: ReviewState }) {
  const { id } = state.review;
  const { running, error } = useStep('points', id);
  if (running)
    return (
      <div className="p-2 pb-0">
        <Working label="The AI reads it again" onCancel={() => cancelStep('points', id)} />
      </div>
    );
  if (!error) return null;
  return (
    <div className="p-2 pb-0">
      <Notice tone="removed">
        The AI did not answer. These are the points from before. {error}
      </Notice>
    </div>
  );
}
