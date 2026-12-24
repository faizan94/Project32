import type { ReviewState } from '@p32/core';
import { Code, Pencil } from 'lucide-react';
import { Button, IconButton } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import { usePlace } from '../../state/place.ts';
import { askIntent, askTitle } from './questions.ts';
import { reviewScope } from './refNames.ts';
import { toggleCode, useChangeUi } from './ui.ts';
import { useRefContext } from './useRefContext.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { filesLine } from './words.ts';

interface ChangeHeaderProps {
  state: ReviewState;
  /** How many files changed. */
  total: number;
  actions: ReviewActions;
}

/** What the change is about, in the words of the person, and that no file is left out. */
export function ChangeHeader({ state, total, actions }: ChangeHeaderProps) {
  const { review, standing } = state;
  const closed = review.approval !== undefined;
  const pointId = usePlace((place) => place.pointId);
  const isOpen = useChangeUi((ui) => pointId !== null && ui.codeOf === pointId);
  const scope = reviewScope(review.base.ref, review.head.ref, useRefContext());
  return (
    <header className="shrink-0 space-y-1 border-b border-edge px-4 py-3">
      <div className="flex items-start gap-1">
        <h1 className="min-w-0 flex-1 text-title font-semibold [overflow-wrap:anywhere]">
          {review.title}
        </h1>
        {!closed && (
          <IconButton
            icon={Pencil}
            label="Rename this change"
            onClick={() => void askTitle(actions, review.title)}
          />
        )}
      </div>
      {scope !== review.title && <p className="truncate text-xs text-faint">{scope}</p>}
      <div className="flex items-start gap-1">
        <p className="max-h-24 min-w-0 flex-1 overflow-auto whitespace-pre-wrap text-soft [overflow-wrap:anywhere]">
          {review.intent || 'You did not write what you wanted.'}
        </p>
        {!closed && (
          <IconButton
            icon={Pencil}
            label="Change what you wanted"
            onClick={() => void askIntent(actions, review)}
          />
        )}
      </div>
      <p className="font-medium">
        {review.points ? filesLine(total, standing) : `${plural(total, 'file')} changed.`}
      </p>
      {review.points && pointId !== null && (
        <Button icon={Code} aria-expanded={isOpen} onClick={() => toggleCode(pointId)}>
          {isOpen ? 'Hide code' : 'Show code'}
        </Button>
      )}
    </header>
  );
}
