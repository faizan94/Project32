import type { ReviewState } from '@p32/core';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Empty, Failed, Loading } from '../../design/States.tsx';
import { correctPlace, usePlace } from '../../state/place.ts';
import { type CurrentReview, useWorkspace } from '../../state/workspace.ts';
import { Attention } from './Attention.tsx';
import { ChangeHeader } from './ChangeHeader.tsx';
import { DecisionBar } from './DecisionBar.tsx';
import { EndBar } from './EndBar.tsx';
import { Evidence } from './Evidence.tsx';
import { NewVersion } from './NewVersion.tsx';
import { PointList } from './PointList.tsx';
import { RecordView } from './RecordDialog.tsx';
import { setLast } from './ui.ts';
import { Unread } from './Unread.tsx';
import { useChangeKeys } from './useChangeKeys.ts';
import { useCurrentPoint } from './useCurrentPoint.ts';
import { type ReviewActions, useReviewActions } from './useReviewActions.ts';

/** The page of one change: its points on the left, the open one in the middle. */
export function ChangeScreen() {
  const { review } = useWorkspace();
  const id = review?.state.review.id ?? '';
  const actions = useReviewActions(id);
  // The line that takes the last decision back belongs to the change it was made in.
  useEffect(() => () => setLast(null), [id]);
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
          <NewVersion state={state} actions={actions} />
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
      <DecisionBar current={current} state={state} busy={actions.busy} />
    </Page>
  );
}

/** An empty change, one nobody read yet, or an old closed one that only has its record. */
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
          <Unread state={state} files={files} actions={actions} />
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
        <EndBar state={state} actions={actions} />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </>
  );
}
