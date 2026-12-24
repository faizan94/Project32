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

const BUTTONS = [
  { verdict: 'engineer', text: 'Send to engineer', key: 'E', icon: UserCog },
  { verdict: 'sent back', text: 'Send back', key: 'B', icon: CornerUpLeft },
  { verdict: 'accepted', text: 'Accept', key: 'A', icon: Check },
] as const;

/** Decides the open point. The keys do the same, see useChangeKeys. */
export function DecisionBar({ current, state, busy }: DecisionBarProps) {
  const { point, blocked, decide, undo } = current;
  if (!point) return null;
  const mark = decisionMark(point, state);
  const { decision } = point;
  const closed = state.review.approval !== undefined;
  const isDecided = decision !== undefined && !state.standing.open.includes(point.id);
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
            : 'The code, a result or what you wanted changed after your decision.'
          : closed
            ? 'No decision on this point.'
            : blocked('accepted')}
      </p>
      {!closed && isDecided && (
        <Button icon={Undo2} disabled={busy} onClick={undo}>
          Undo
        </Button>
      )}
      {!closed &&
        !isDecided &&
        BUTTONS.map(({ verdict, text, key, icon }) => {
          const why = blocked(verdict);
          return (
            <Button
              key={verdict}
              icon={icon}
              variant={verdict === 'accepted' ? 'primary' : 'soft'}
              aria-keyshortcuts={key}
              title={why || `Key: ${key}`}
              disabled={busy || why !== ''}
              onClick={() => void decide(verdict)}
            >
              {text}
            </Button>
          );
        })}
    </footer>
  );
}
