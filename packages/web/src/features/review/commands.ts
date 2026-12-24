import {
  ArrowDown,
  Check,
  FileCheck2,
  GitPullRequestArrow,
  LogOut,
  PanelLeft,
  Pencil,
  MessageSquareWarning,
  Plus,
  Radar,
  RefreshCw,
  Sparkles,
  Stamp,
  Trash2,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { useProject, useReviews } from '../../api/queries.ts';
import { dateTime } from '../../design/format.ts';
import { toast } from '../../design/toast.tsx';
import type { Action } from '../../plugins/types.ts';
import { openReview, usePlace } from '../../state/place.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { updateBranches } from './branches.ts';
import { runBrief } from './brief.ts';
import { checkDrift } from './drift.ts';
import { usePanelOpen } from './panelOpen.ts';
import {
  askApprove,
  askConcern,
  askDelete,
  askIntent,
  askReject,
  askReopen,
  askTitle,
  giveOk,
} from './questions.ts';
import { nextPath, openPathOf, whyNot, withoutOk } from './review.ts';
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
  const { data: project } = useProject();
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
  if (project && !project.plainFolder)
    list.push({
      id: 'update-branches',
      title: 'Get latest branches',
      group,
      keywords: 'fetch pull remote origin update refresh git',
      icon: RefreshCw,
      phrases: ['update the branches', 'fetch the branches'],
      // It uses the network, so an answer of the AI alone must not start it.
      askFirst: 'Get the latest branches from the remote?',
      run: () => {
        toast('Getting the latest branches');
        void updateBranches().then((problem) =>
          problem ? toast(problem, 'removed') : toast('Branches are up to date', 'added'),
        );
      },
    });
  if (workspace && current && state) {
    const { review, progress } = state;
    const paths = current.diff.files.map((file) => file.path);
    if (paths.length > 0) {
      list.push({
        id: 'next-file',
        title: 'Next file to look at',
        group,
        keywords: 'changed open',
        icon: ArrowDown,
        phrases: ['next file', 'next', 'next one', 'next change'],
        run: () => openFile(workspace.index, nextPath(paths, openPathOf(target), progress.open)),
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
          runBrief(current, model);
        },
      });
    }
    if (!review.approval) {
      list.push(
        {
          id: 'edit-intent',
          title: 'Edit intent',
          group,
          keywords: 'goal meant',
          icon: Pencil,
          run: () => void askIntent(actions, review),
        },
        {
          id: 'rename-review',
          title: 'Rename review',
          group,
          keywords: 'title',
          icon: Pencil,
          run: () => void askTitle(actions, review.title),
        },
      );
    }
    if (review.approval) {
      list.push({
        id: 'reopen',
        title: 'Reopen review',
        group,
        icon: Undo2,
        strict: true,
        danger: true,
        phrases: ['reopen', 'reopen review'],
        run: () => void askReopen(actions),
      });
    } else {
      if (target?.kind === 'box' && target.changed.length > 0) {
        const settling = target.changed.map((file) => file.path);
        const left = withoutOk(settling, review, progress);
        const blocked = actions.blocked(left);
        const say = (reason: string) => {
          toast(reason);
          return reason;
        };
        list.push(
          {
            id: 'ok',
            title: `OK ${target.box.title}`,
            group,
            keywords: 'settle verdict',
            icon: Check,
            phrases: ['mark this ok', 'mark this as ok', 'mark it ok', 'mark it as ok'],
            strict: true,
            ...(blocked ? {} : { askFirst: `Mark ${target.box.title} as OK?` }),
            run: () => (blocked ? say(blocked) : void giveOk(actions, review, left)),
          },
          {
            id: 'concern',
            title: `Concern about ${target.box.title}`,
            group,
            keywords: 'settle verdict comment',
            icon: MessageSquareWarning,
            strict: true,
            phrases: ['add a concern', 'add a concern ...'],
            run: (said) => {
              const reason = actions.blocked(settling);
              return reason ? say(reason) : void askConcern(actions, review, settling, said);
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
          strict: true,
          danger: true,
          phrases: ['approve', 'approve this', 'approve review', 'sign off'],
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
            const answer = whyNot(state);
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
        strict: true,
        danger: true,
        phrases: ['reject', 'reject this', 'reject review'],
        run: () => void askReject(actions, review.title),
      });
    }
    if (ready && review.intent) {
      list.push({
        id: 'drift',
        title: 'Does it match the intent?',
        group,
        keywords: 'check drift ai',
        icon: Radar,
        phrases: ['check the intent', 'does it fit the intent'],
        run: () => checkDrift(current, model),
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
  for (const summary of reviews ?? []) {
    const { id, title, state: status } = summary;
    // Reviews can have the same title.
    const detail = dateTime(summary.createdAt);
    list.push({
      id: `delete-${id}`,
      title: `Delete review ${title}`,
      detail,
      group,
      keywords: 'remove',
      icon: Trash2,
      danger: true,
      notOnCall: true,
      run: () => void askDelete(summary),
    });
    if (id === reviewId) continue;
    list.push({
      id: `review-${id}`,
      title: `Switch to review ${title}`,
      detail,
      group,
      keywords: 'open',
      hint: status,
      icon: GitPullRequestArrow,
      run: () => openReview(id),
    });
  }
  return list;
}
