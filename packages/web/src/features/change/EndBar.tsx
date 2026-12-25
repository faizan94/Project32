import type { ReviewState } from '@p32/core';
import { Copy, FileText, Stamp, Undo2 } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { dateTime } from '../../design/format.ts';
import { copyText } from '../../design/share.ts';
import { askFinish, askReopen, askSignOff } from './questions.ts';
import { openDialog } from './ui.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { endStep } from './words.ts';

interface EndBarProps {
  state: ReviewState;
  actions: ReviewActions;
}

/** Where the review stands, and the one button that ends it. Named by what it will say. */
export function EndBar({ state, actions }: EndBarProps) {
  const { approval } = state.review;
  if (approval) return <Closed state={state} actions={actions} />;
  const { line, action, blocked } = endStep(state);
  if (!line) return null;
  return (
    <footer
      aria-label="End of the review"
      className="shrink-0 space-y-2 border-t border-edge bg-raised px-4 py-3"
    >
      <p role="status">{line}</p>
      {action === 'sign-off' && (
        <Button
          icon={Stamp}
          variant="primary"
          className="w-full"
          disabled={actions.busy || blocked !== ''}
          onClick={() => void askSignOff(actions, state)}
        >
          Sign off
        </Button>
      )}
      {action === 'finish' && (
        <Button
          className="w-full"
          disabled={actions.busy}
          onClick={() => void askFinish(actions, state)}
        >
          Finish: needs changes
        </Button>
      )}
      {action === 'finish' && state.standing.open.length > 0 && (
        <p className="text-xs text-soft">
          You can finish now. The message says what you did not decide.
        </p>
      )}
      {blocked && <p className="text-xs text-changed">{blocked}</p>}
    </footer>
  );
}

function Closed({ state, actions }: EndBarProps) {
  const { approval } = state.review;
  if (!approval) return null;
  const isSigned = approval.verdict === 'approved';
  return (
    <footer
      aria-label="End of the review"
      className="shrink-0 space-y-2 border-t border-edge bg-raised px-4 py-3"
    >
      <p className="font-semibold">
        {isSigned ? 'Signed off. Nothing was released.' : 'Needs changes. Nothing was sent.'}
      </p>
      <p className="text-xs text-soft [overflow-wrap:anywhere]">
        {approval.by}, {dateTime(approval.at)}
      </p>
      <div className="flex flex-wrap gap-2">
        {!isSigned && approval.note && (
          <Button icon={Copy} onClick={() => void copyText(approval.note)}>
            Copy the message
          </Button>
        )}
        <Button icon={FileText} onClick={() => openDialog('record')}>
          Show record
        </Button>
        <Button
          variant="ghost"
          icon={Undo2}
          disabled={actions.busy}
          onClick={() => void askReopen(actions)}
        >
          Reopen
        </Button>
      </div>
    </footer>
  );
}
