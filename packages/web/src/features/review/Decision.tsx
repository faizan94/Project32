import type { Approval, ReviewProgress, ReviewState } from '@p32/core';
import { FileCheck2, Stamp, Undo2 } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { dateTime } from '../../design/format.ts';
import { Notice } from '../../design/States.tsx';
import { askApprove, askReject, askReopen } from './questions.ts';
import { refName } from './review.ts';
import { openDialog } from './ui.ts';
import type { ReviewActions } from './useReviewActions.ts';

interface DecisionProps {
  state: ReviewState;
  actions: ReviewActions;
}

/** Approve or reject, or what was decided. */
export function Decision({ state, actions }: DecisionProps) {
  const { review, progress } = state;
  return (
    <footer className="space-y-2.5 border-t border-edge p-4">
      {review.approval ? (
        <Decided approval={review.approval} movedOn={state.movedOn} actions={actions} />
      ) : (
        <>
          {!progress.canApprove && <p className="text-xs text-faint">{whyNot(progress)}</p>}
          <div className="flex gap-2">
            <Button
              icon={Stamp}
              variant="primary"
              className="flex-1"
              disabled={!progress.canApprove || actions.busy}
              onClick={() => void askApprove(actions, review.title)}
            >
              Approve
            </Button>
            <Button
              variant="danger"
              disabled={actions.busy}
              onClick={() => void askReject(actions, review.title)}
            >
              Reject
            </Button>
          </div>
        </>
      )}
    </footer>
  );
}

function whyNot({ total, open, concern }: ReviewProgress): string {
  if (total === 0) return 'Nothing changed, so there is nothing to approve.';
  if (open.length > 0)
    return `Settle ${open.length === 1 ? 'the last open file' : `${open.length} more files`} to approve.`;
  return concern === 1 ? 'One file has a concern.' : `${concern} files have a concern.`;
}

function Decided({
  approval,
  movedOn,
  actions,
}: {
  approval: Approval;
  movedOn: boolean;
  actions: ReviewActions;
}) {
  const approved = approval.verdict === 'approved';
  return (
    <div className="appear space-y-3">
      <Notice tone={approved ? 'added' : 'removed'}>
        <p className="text-sm font-semibold">
          {approved ? 'Approved' : 'Rejected'} by {approval.by || 'unknown'}
        </p>
        <p className="text-xs">
          {dateTime(approval.at)}, commit{' '}
          <span className="font-mono">{refName(approval.headSha)}</span>
        </p>
        {approval.note && <p className="mt-1.5 text-ink">{approval.note}</p>}
      </Notice>
      {movedOn && (
        <Notice tone="changed">
          The code changed after this was {approval.verdict}. Reopen the review to look again.
        </Notice>
      )}
      <div className="flex gap-2">
        <Button icon={FileCheck2} className="flex-1" onClick={() => openDialog('record')}>
          View record
        </Button>
        <Button
          icon={Undo2}
          variant="ghost"
          disabled={actions.busy}
          onClick={() => void askReopen(actions)}
        >
          Reopen
        </Button>
      </div>
    </div>
  );
}
