import type { Approval, ReviewState } from '@p32/core';
import { CornerUpLeft, FileCheck2, Stamp, Undo2 } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { dateTime } from '../../design/format.ts';
import { Notice } from '../../design/States.tsx';
import { askReopen, askSign } from './questions.ts';
import { decidedVersion } from './refNames.ts';
import { openDialog } from './ui.ts';
import { useRefContext } from './useRefContext.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { signStep, triedLine } from './words.ts';

interface SignBarProps {
  state: ReviewState;
  actions: ReviewActions;
}

/** The one signature at the end, or what was signed. It has no key on purpose. */
export function SignBar({ state, actions }: SignBarProps) {
  const { review, standing } = state;
  if (review.approval)
    return <Closed approval={review.approval} movedOn={state.movedOn} actions={actions} />;
  if (!review.points || standing.total === 0) return null;
  const { label, verdict } = signStep(state);
  return (
    <footer className="shrink-0 space-y-2 border-t border-edge p-3">
      <p className="text-xs text-soft">
        {standing.open.length === 0 && (
          <span className="font-semibold text-ink">All decided. </span>
        )}
        {triedLine(standing)}
      </p>
      <Button
        icon={verdict === 'rejected' ? CornerUpLeft : Stamp}
        variant={verdict === 'rejected' ? 'danger' : 'primary'}
        className="h-auto! min-h-8 w-full py-1 whitespace-normal!"
        disabled={verdict === null || actions.busy}
        onClick={() => void askSign(actions, state)}
      >
        {label}
      </Button>
    </footer>
  );
}

interface ClosedProps {
  approval: Approval;
  movedOn: boolean;
  actions: ReviewActions;
}

function Closed({ approval, movedOn, actions }: ClosedProps) {
  const { plainFolder } = useRefContext();
  const signed = approval.verdict === 'approved';
  return (
    <footer className="shrink-0 space-y-3 border-t border-edge p-3">
      <Notice tone={signed ? 'added' : 'changed'}>
        <p className="font-semibold">
          {signed ? 'Signed' : 'Sent back'} by {approval.by || 'unknown'}
        </p>
        <p className="text-xs">
          {dateTime(approval.at)}
          {!plainFolder && `, ${decidedVersion(approval.headSha)}`}
        </p>
        {approval.note && (
          <p className="mt-1.5 max-h-24 overflow-auto whitespace-pre-line text-ink">
            {approval.note}
          </p>
        )}
      </Notice>
      {movedOn && (
        <Notice tone="changed">The code changed after this. Reopen it to look again.</Notice>
      )}
      <div className="flex gap-2">
        <Button icon={FileCheck2} className="flex-1" onClick={() => openDialog('record')}>
          Show record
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
    </footer>
  );
}
