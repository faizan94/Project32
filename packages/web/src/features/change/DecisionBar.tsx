import type { ReviewState } from '@p32/core';
import { Check, CornerUpLeft, Undo2, UserCog } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { dateTime } from '../../design/format.ts';
import { MarkBadge } from './MarkBadge.tsx';
import { decisionMark } from './marks.ts';
import type { CurrentPoint } from './useCurrentPoint.ts';

interface DecisionBarProps {
  current: CurrentPoint;
  state: ReviewState;
  busy: boolean;
}

/** Decides the open point. The keys do the same, see useChangeKeys. */
export function DecisionBar({ current, state, busy }: DecisionBarProps) {
  const { point, blocked, decide, undo } = current;
  if (!point) return null;
  const mark = decisionMark(point, state);
  const { decision } = point;
  const closed = state.review.approval !== undefined;
  const isDecided = decision !== undefined && !state.standing.open.includes(point.id);
  const reason = blocked('accepted');
  return (
    <footer
      aria-label="Your decision"
      className="flex h-14 shrink-0 items-center gap-2 border-t border-edge bg-raised px-4"
    >
      {mark && <MarkBadge mark={mark} />}
      <p className="min-w-0 flex-1 truncate text-soft" title={decision?.note}>
        {decision
          ? isDecided
            ? [`${decision.by}, ${dateTime(decision.at)}`, decision.note].filter(Boolean).join('. ')
            : 'The code or a result changed after your decision.'
          : closed
            ? 'No decision on this point.'
            : reason}
      </p>
      {!closed && isDecided && (
        <Button icon={Undo2} disabled={busy} onClick={undo}>
          Undo
        </Button>
      )}
      {!closed && !isDecided && (
        <>
          <Button
            icon={UserCog}
            aria-keyshortcuts="E"
            title="Key: E"
            disabled={busy || blocked('engineer') !== ''}
            onClick={() => void decide('engineer')}
          >
            Send to engineer
          </Button>
          <Button
            icon={CornerUpLeft}
            aria-keyshortcuts="B"
            title="Key: B"
            disabled={busy || blocked('sent back') !== ''}
            onClick={() => void decide('sent back')}
          >
            Send back
          </Button>
          <Button
            icon={Check}
            variant="primary"
            aria-keyshortcuts="A"
            title={reason || 'Key: A'}
            disabled={busy || reason !== ''}
            onClick={() => void decide('accepted')}
          >
            Accept
          </Button>
        </>
      )}
    </footer>
  );
}
