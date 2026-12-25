import type { ReviewState } from '@p32/core';
import { Pencil } from 'lucide-react';
import { IconButton } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import { groupedPoints, orderedPoints } from './points.ts';
import { askIntent, askTitle } from './questions.ts';
import { reviewScope } from './refNames.ts';
import { useRefContext } from './useRefContext.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { partlyRead, topLine } from './words.ts';

interface ChangeHeaderProps {
  state: ReviewState;
  /** How many files changed. */
  total: number;
  actions: ReviewActions;
}

/** What the person asked for, and how the change stands in one line. Says what the AI left out. */
export function ChangeHeader({ state, total, actions }: ChangeHeaderProps) {
  const { review } = state;
  const closed = review.approval !== undefined;
  const scope = reviewScope(review.base.ref, review.head.ref, useRefContext());
  // A title made from the request is its first sentence. Then only the rest follows below.
  const isStart = review.intent.startsWith(review.title);
  const rest = isStart
    ? review.intent.slice(review.title.length).replace(/^[\s.!?]+/, '')
    : review.intent;
  const groups = groupedPoints(orderedPoints(state), state).map(({ group, points }) => ({
    group,
    count: points.length,
  }));
  const partly = partlyRead(review.points ?? []);
  const editRequest = (
    <IconButton
      icon={Pencil}
      label="Change what you asked for"
      onClick={() => void askIntent(actions, review)}
    />
  );
  return (
    <header className="shrink-0 space-y-1.5 border-b border-edge px-4 py-3">
      <div className="flex items-start gap-1">
        <h1 className="min-w-0 flex-1 text-title font-semibold [overflow-wrap:anywhere]">
          {review.title}
        </h1>
        {!closed &&
          (isStart ? (
            !rest && editRequest
          ) : (
            <IconButton
              icon={Pencil}
              label="Rename this change"
              onClick={() => void askTitle(actions, review.title)}
            />
          ))}
      </div>
      {(rest || !review.intent) && (
        <div className="flex items-start gap-1">
          <p className="max-h-24 min-w-0 flex-1 overflow-auto whitespace-pre-wrap text-soft [overflow-wrap:anywhere]">
            {rest
              ? isStart
                ? rest
                : `You asked: ${rest}`
              : 'You did not write what you asked for.'}
          </p>
          {!closed && editRequest}
        </div>
      )}
      {scope !== review.title && <p className="truncate text-xs text-faint">{scope}</p>}
      <p className="font-medium">
        {review.points ? topLine(total, groups) : `${plural(total, 'file')} changed.`}
      </p>
      {partly.length > 0 && (
        <p className="max-h-16 overflow-auto text-xs text-changed [overflow-wrap:anywhere]">
          The AI read these files only in part: {partly.join(', ')}
        </p>
      )}
      {(review.leftOut ?? []).map((line) => (
        <p key={line} className="text-xs text-soft [overflow-wrap:anywhere]">
          {line}
        </p>
      ))}
    </header>
  );
}
