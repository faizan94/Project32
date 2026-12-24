import {
  Check,
  FileCheck2,
  GitPullRequestArrow,
  LogOut,
  PanelLeft,
  MessageSquareWarning,
  Plus,
  Radar,
  Stamp,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { useReviews } from '../../api/queries.ts';
import type { Action } from '../../plugins/types.ts';
import { openReview, usePlace } from '../../state/place.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { checkDrift } from './drift.ts';
import { usePanelOpen } from './panelOpen.ts';
import { askApprove, askConcern, askReject, askReopen, giveOk } from './questions.ts';
import { openDialog } from './ui.ts';
import { useReviewActions } from './useReviewActions.ts';

const group = 'Review';

/** Review commands for the palette. Only those that can run now are listed. */
export function useReviewCommands(): Action[] {
  const reviewId = usePlace((place) => place.reviewId);
  const { data: reviews } = useReviews();
  const state = useWorkspaceOrNull()?.review?.state;
  const target = useTarget();
  const { ready, model } = useAi();
  const actions = useReviewActions(state);
  const [panelOpen, togglePanel] = usePanelOpen();

  const list: Action[] = [
    {
      id: 'start-review',
      title: 'Start review',
      group,
      keywords: 'new branch pull request changes',
      icon: Plus,
      run: () => openDialog('start'),
    },
  ];
  if (state) {
    const { review, progress } = state;
    if (review.approval) {
      list.push({
        id: 'reopen',
        title: 'Reopen review',
        group,
        icon: Undo2,
        run: () => void askReopen(actions),
      });
    } else {
      if (target?.kind === 'box' && target.changed.length > 0) {
        const paths = target.changed.map((file) => file.path);
        list.push(
          {
            id: 'ok',
            title: `OK ${target.box.title}`,
            group,
            keywords: 'settle verdict',
            icon: Check,
            run: () => void giveOk(actions, review, paths),
          },
          {
            id: 'concern',
            title: `Concern about ${target.box.title}`,
            group,
            keywords: 'settle verdict comment',
            icon: MessageSquareWarning,
            run: () => void askConcern(actions, paths),
          },
        );
      }
      if (progress.canApprove) {
        list.push({
          id: 'approve',
          title: 'Approve review',
          group,
          keywords: 'sign off',
          icon: Stamp,
          run: () => void askApprove(actions, review.title),
        });
      }
      list.push({
        id: 'reject',
        title: 'Reject review',
        group,
        icon: XCircle,
        run: () => void askReject(actions, review.title),
      });
    }
    if (ready && review.intent) {
      list.push({
        id: 'drift',
        title: 'Check drift',
        group,
        keywords: 'intent ai',
        icon: Radar,
        run: () => checkDrift(review.id, model),
      });
    }
    list.push({
      id: 'record',
      title: 'View review record',
      group,
      keywords: 'approval export',
      icon: FileCheck2,
      run: () => openDialog('record'),
    });
  }
  if (state)
    list.push({
      id: 'review-panel',
      title: panelOpen ? 'Hide review panel' : 'Show review panel',
      group,
      keywords: 'side collapse fold',
      icon: PanelLeft,
      run: togglePanel,
    });
  if (reviewId)
    list.push({
      id: 'leave-review',
      title: 'Leave review',
      group,
      keywords: 'exit close',
      icon: LogOut,
      run: () => openReview(null),
    });
  for (const { id, title, state: status } of reviews ?? []) {
    if (id === reviewId) continue;
    list.push({
      id: `review-${id}`,
      title: `Switch to review ${title}`,
      group,
      keywords: 'open',
      hint: status,
      icon: GitPullRequestArrow,
      run: () => openReview(id),
    });
  }
  return list;
}
