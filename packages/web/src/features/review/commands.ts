import {
  ArrowDown,
  Check,
  FileCheck2,
  GitPullRequestArrow,
  LogOut,
  PanelLeft,
  MessageSquareWarning,
  Plus,
  Radar,
  Sparkles,
  Stamp,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { useReviews } from '../../api/queries.ts';
import { toast } from '../../design/toast.tsx';
import type { Action } from '../../plugins/types.ts';
import { openReview, usePlace } from '../../state/place.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { runBrief } from './brief.ts';
import { checkDrift } from './drift.ts';
import { usePanelOpen } from './panelOpen.ts';
import { askApprove, askConcern, askReject, askReopen, giveOk } from './questions.ts';
import { groupByTopBox, nextPath, whyNot } from './review.ts';
import { openDialog } from './ui.ts';
import { openFile } from './useOpenFile.ts';
import { useReviewActions } from './useReviewActions.ts';

const group = 'Review';

/** Review commands for the palette. Only those that can run now are listed. */
export function useReviewCommands(): Action[] {
  const reviewId = usePlace((place) => place.reviewId);
  const { data: reviews } = useReviews();
  const workspace = useWorkspaceOrNull();
  const current = workspace?.review;
  const state = current?.state;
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
      phrases: ['new review', 'review this'],
      run: () => openDialog('start'),
    },
  ];
  if (workspace && current && state) {
    const { review, progress } = state;
    const paths = groupByTopBox(current.diff.files, workspace.index).flatMap((group) =>
      group.files.map(({ change }) => change.path),
    );
    if (paths.length > 0) {
      const only = target?.kind === 'box' && target.changed.length === 1 ? target.changed[0] : null;
      list.push({
        id: 'next-file',
        title: 'Next file to settle',
        group,
        keywords: 'changed open',
        icon: ArrowDown,
        phrases: ['next file', 'next', 'next one', 'next change'],
        run: () => openFile(workspace.index, nextPath(paths, only?.path, progress.open)),
      });
    }
    if (ready) {
      list.push({
        id: 'brief',
        title: 'Explain this review',
        group,
        keywords: 'ai guide summary change',
        icon: Sparkles,
        phrases: ['explain this change', 'explain the change', 'explain everything'],
        run: () => {
          if (!panelOpen) togglePanel();
          runBrief(review.id, model);
        },
      });
    }
    if (review.approval) {
      list.push({
        id: 'reopen',
        title: 'Reopen review',
        group,
        icon: Undo2,
        phrases: ['reopen'],
        run: () => void askReopen(actions),
      });
    } else {
      if (target?.kind === 'box' && target.changed.length > 0) {
        const settling = target.changed.map((file) => file.path);
        list.push(
          {
            id: 'ok',
            title: `OK ${target.box.title}`,
            group,
            keywords: 'settle verdict',
            icon: Check,
            phrases: ['mark this ok', 'mark this as ok', 'mark it ok', 'mark it as ok'],
            askFirst: `Mark ${target.box.title} as OK?`,
            run: () => void giveOk(actions, review, settling),
          },
          {
            id: 'concern',
            title: `Concern about ${target.box.title}`,
            group,
            keywords: 'settle verdict comment',
            icon: MessageSquareWarning,
            phrases: ['add concern ...', 'add a concern ...', 'concern ...', 'add a concern'],
            run: (said) => {
              if (said) actions.settle({ paths: settling, verdict: 'concern', comment: said });
              else void askConcern(actions, settling);
            },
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
          phrases: ['approve', 'approve this', 'sign off'],
          run: () => void askApprove(actions, review.title),
        });
      } else {
        list.push({
          id: 'whats-left',
          title: 'What is left before I can approve?',
          group,
          keywords: 'sign off open',
          icon: Stamp,
          phrases: ['approve', 'approve this', 'approve review', 'sign off', 'what is left'],
          run: () => {
            const answer = whyNot(progress);
            toast(answer);
            return answer;
          },
        });
      }
      list.push({
        id: 'reject',
        title: 'Reject review',
        group,
        icon: XCircle,
        phrases: ['reject', 'reject this'],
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
        phrases: ['check the drift', 'does it fit the intent'],
        run: () => checkDrift(review.id, model),
      });
    }
    list.push({
      id: 'record',
      title: 'View review record',
      group,
      keywords: 'approval export',
      icon: FileCheck2,
      phrases: ['show the record', 'open the record'],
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
      phrases: [panelOpen ? 'hide the panel' : 'show the panel'],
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
