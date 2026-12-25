import type { ReviewState } from '@p32/core';
import { Check, Copy, CornerUpLeft, Undo2, UserCog } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { dateTime } from '../../design/format.ts';
import { copyText } from '../../design/share.ts';
import { MarkBadge } from './MarkBadge.tsx';
import { decisionMark } from './marks.ts';
import { useChangeUi } from './ui.ts';
import type { CurrentPoint } from './useCurrentPoint.ts';
import { engineerQuestion } from './words.ts';

interface DecisionBarProps {
  current: CurrentPoint;
  state: ReviewState;
  busy: boolean;
}

// Three equal buttons in fixed places. None is the bright one, so none is the easy way out.
const BUTTONS = [
  { verdict: 'accepted', text: 'Accept', key: 'A', icon: Check },
  { verdict: 'sent back', text: 'Needs changes', key: 'N', icon: CornerUpLeft },
  { verdict: 'engineer', text: 'Ask an engineer', key: 'E', icon: UserCog },
] as const;

/** Decides the open point. The keys do the same, see useChangeKeys. */
export function DecisionBar({ current, state, busy }: DecisionBarProps) {
  const { point, blocked, decide, undo } = current;
  const last = useChangeUi((ui) => ui.last);
  if (!point) return null;
  const mark = decisionMark(point, state);
  const { decision } = point;
  const closed = state.review.approval !== undefined;
  const isDecided = decision !== undefined && !state.standing.open.includes(point.id);
  const isAsked = isDecided && decision.verdict === 'engineer';
  const said = decision
    ? [`${decision.by}, ${dateTime(decision.at)}`, decision.note].filter(Boolean).join('. ')
    : '';
  return (
    <footer aria-label="Your decision" className="shrink-0 border-t border-edge bg-raised">
      {last && last.reviewId === state.review.id && last.pointId !== point.id && (
        <div className="flex items-center gap-2 border-b border-edge px-4 py-1.5 text-soft">
          <p role="status" className="min-w-0 flex-1 truncate" title={last.text}>
            {last.text}
          </p>
          <Button variant="ghost" icon={Undo2} disabled={busy} onClick={last.undo}>
            Undo
          </Button>
        </div>
      )}
      <div className="flex min-h-14 flex-wrap items-center gap-2 px-4 py-2">
        {isDecided && mark && <MarkBadge mark={mark} />}
        <p className="min-w-40 flex-1 text-soft [overflow-wrap:anywhere]">
          {isDecided
            ? `${isAsked ? 'Nobody was told yet. ' : ''}${said}`
            : closed
              ? 'No decision on this point.'
              : blocked('accepted')}
        </p>
        {isAsked && (
          <Button
            icon={Copy}
            onClick={() => void copyText(engineerQuestion(state.review.title, point))}
          >
            Copy the question
          </Button>
        )}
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
                aria-keyshortcuts={key}
                title={why || `Key: ${key}`}
                disabled={busy || why !== ''}
                onClick={() => void decide(verdict)}
              >
                {text}
              </Button>
            );
          })}
      </div>
    </footer>
  );
}
