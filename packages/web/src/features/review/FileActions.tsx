import { settleState } from '@p32/core';
import { Check, MessageSquareWarning } from 'lucide-react';
import { IconButton } from '../../design/Button.tsx';
import { useWorkspace } from '../../state/workspace.ts';
import { askConcern, giveOk } from './questions.ts';
import { SettleIcon } from './SettleIcon.tsx';
import { useReviewActions } from './useReviewActions.ts';

/** Settles one file in a list of changed files. */
export function FileActions({ path }: { path: string }) {
  const state = useWorkspace().review?.state;
  const actions = useReviewActions(state);
  if (!state) return null;
  const { review, progress } = state;
  const blocked = actions.blocked([path]);
  return (
    <div className="flex items-center gap-0.5">
      <SettleIcon state={settleState([path], review, progress)} />
      {!review.approval && (
        <>
          <IconButton
            icon={Check}
            label={blocked || `OK for ${path}`}
            disabled={actions.busy || blocked !== ''}
            onClick={() => void giveOk(actions, review, [path])}
          />
          <IconButton
            icon={MessageSquareWarning}
            label={blocked || `Concern about ${path}`}
            disabled={actions.busy || blocked !== ''}
            onClick={() => void askConcern(actions, review, [path])}
          />
        </>
      )}
    </div>
  );
}
