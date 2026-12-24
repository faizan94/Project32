import { useEffect } from 'react';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { useReviewActions } from './useReviewActions.ts';

/** Writes in the review log which boxes and files the person opened. */
export function SeenTracker() {
  const state = useWorkspaceOrNull()?.review?.state;
  const target = useTarget();
  const { markSeen } = useReviewActions(state);
  const open = state !== undefined && !state.review.approval;
  const seen =
    target?.kind === 'box' && target.box.kind !== 'goal' ? (target.path ?? target.box.id) : null;
  useEffect(() => {
    if (open && seen) markSeen(seen);
  }, [open, seen, markSeen]);
  return null;
}
