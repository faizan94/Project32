import { type ReviewState, type ReviewSummary, STATE_WORDS } from '@p32/core';
import {
  ArrowDown,
  Check,
  Code,
  CornerUpLeft,
  FileCheck2,
  GitPullRequestArrow,
  LogOut,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Stamp,
  Trash2,
  Undo2,
  UserCog,
} from 'lucide-react';
import { type AiStatus, useAi } from '../../api/ai.ts';
import { useProject, useReviews } from '../../api/queries.ts';
import { dateTime, plural } from '../../design/format.ts';
import { toast } from '../../design/toast.tsx';
import type { Action } from '../../plugins/types.ts';
import { go, openReview, usePlace } from '../../state/place.ts';
import { useWorkspaceOrNull } from '../../state/workspace.ts';
import { updateBranches } from './branches.ts';
import { runExamples } from './draft.ts';
import { nextOpen } from './points.ts';
import {
  askDelete,
  askFinish,
  askIntent,
  askReopen,
  askRun,
  askSignOff,
  askTitle,
  checkPoint,
  readChange,
} from './questions.ts';
import { toggleCode, openDialog } from './ui.ts';
import { type CurrentPoint, useCurrentPoint } from './useCurrentPoint.ts';
import { type ReviewActions, useReviewActions } from './useReviewActions.ts';
import { endStep } from './words.ts';

/** Every command here is listed under the same name. */
type Command = Omit<Action, 'group'>;

/**
 * For steps only the person may take, on the page or in the command list. The server drops a
 * command with danger when the AI picks it. A strict one without phrases is never started by a talk.
 */
const byHand = { strict: true, danger: true } as const;

/** Commands on changes. Only those that can run now are listed. */
export function useChangeCommands(): Action[] {
  const reviewId = usePlace((place) => place.reviewId);
  const { data: reviews = [] } = useReviews();
  const { data: project } = useProject();
  const state = useWorkspaceOrNull()?.review?.state;
  const actions = useReviewActions(state?.review.id ?? '');
  const current = useCurrentPoint(state, actions);
  const ai = useAi();
  return [
    {
      id: 'start-review',
      title: 'Review a change',
      keywords: 'new start branch pull request check',
      icon: Plus,
      phrases: ['review a change', 'start a change', 'start a review', 'new change', 'new review'],
      run: () => openDialog('start'),
    },
    ...(project && !project.plainFolder ? [branches] : []),
    ...(state && !state.review.approval ? openCommands(state, actions, current, ai) : []),
    ...(state ? readCommands(state, actions, current) : []),
    ...(reviewId ? [leave] : []),
    ...reviews.flatMap((summary) => listed(summary, reviewId)),
  ].map((command) => ({ ...command, group: 'Change' }));
}

const branches: Command = {
  id: 'update-branches',
  title: 'Check for newer work',
  keywords: 'fetch pull remote origin update refresh git branches latest',
  icon: RefreshCw,
  phrases: ['check for newer work', 'update the branches', 'fetch the branches'],
  // It uses the network, so an answer of the AI alone must not start it.
  askFirst: 'Check the remote for newer work?',
  run: () => {
    toast('Checking for newer work');
    void updateBranches().then((problem) =>
      problem ? toast(problem, 'removed') : toast('You have the newest work', 'added'),
    );
  },
};

const leave: Command = {
  id: 'leave-review',
  title: 'Go back Home',
  keywords: 'exit close leave',
  icon: LogOut,
  phrases: ['go home', 'go back'],
  run: () => openReview(null),
};

/** What can be done while the change is not closed. */
function openCommands(
  state: ReviewState,
  actions: ReviewActions,
  current: CurrentPoint,
  ai: AiStatus,
): Command[] {
  const { review } = state;
  const examples = review.examples?.length ?? 0;
  const { action, blocked } = endStep(state);
  const { point } = current;
  return [
    ...(current.point ? decisions(current) : []),
    ...(examples > 0
      ? [
          {
            id: 'run-examples',
            title: `Run ${plural(examples, 'example')}`,
            keywords: 'test try check',
            icon: Play,
            ...byHand,
            run: () =>
              void askRun(examples).then((yes) => (yes ? runExamples(review.id) : undefined)),
          },
        ]
      : []),
    ...(action === 'sign-off' && !blocked
      ? [
          {
            id: 'sign-off',
            title: 'Sign off',
            keywords: 'approve sign finish done',
            icon: Stamp,
            ...byHand,
            run: () => void askSignOff(actions, state),
          },
        ]
      : []),
    {
      id: 'finish-change',
      title: 'Finish: needs changes',
      keywords: 'reject send back whole change',
      icon: CornerUpLeft,
      ...byHand,
      run: () => void askFinish(actions, state),
    },
    ...(ai.ready
      ? [
          {
            id: 'read-change',
            title: review.points ? 'Read the new version' : 'Let the AI read this change',
            keywords: 'ai points examples again draft check',
            icon: Sparkles,
            // It sends the code to the AI, so an answer of the AI alone must not start it.
            askFirst: 'Let the AI read this change?',
            run: () => void readChange(actions, review, ai.model),
          },
          ...(point
            ? [
                {
                  id: 'check-point',
                  title: 'Check this point',
                  keywords: 'ai examples try test',
                  icon: Sparkles,
                  askFirst: 'Let the AI write examples for this point?',
                  run: () => void checkPoint(actions, review, ai.model, point.id),
                },
              ]
            : []),
        ]
      : []),
    {
      id: 'edit-intent',
      title: 'Change what I asked for',
      keywords: 'intent goal meant wanted request',
      icon: Pencil,
      run: () => void askIntent(actions, review),
    },
    {
      id: 'rename-review',
      title: 'Rename this change',
      keywords: 'title',
      icon: Pencil,
      run: () => void askTitle(actions, review.title),
    },
  ];
}

/** The same path as the buttons and keys, so what is not on screen cannot be decided here either. */
const decisions = ({ decide }: CurrentPoint): Command[] => [
  {
    id: 'accept-point',
    title: 'Accept this point',
    keywords: 'ok yes',
    hint: 'A',
    icon: Check,
    ...byHand,
    run: () => void decide('accepted'),
  },
  {
    id: 'needs-changes-point',
    title: 'This point needs changes',
    keywords: 'no wrong reject send back',
    hint: 'N',
    icon: CornerUpLeft,
    ...byHand,
    run: () => void decide('sent back'),
  },
  {
    id: 'engineer-point',
    title: 'Ask an engineer about this point',
    keywords: 'help send',
    hint: 'E',
    icon: UserCog,
    ...byHand,
    run: () => void decide('engineer'),
  },
];

/** What only looks, and works in a closed change too. */
function readCommands(
  { review, standing }: ReviewState,
  actions: ReviewActions,
  { points, point }: CurrentPoint,
): Command[] {
  const ids = points.map(({ id }) => id);
  const next = nextOpen(ids, point?.id ?? null, standing.open.length > 0 ? standing.open : ids);
  return [
    ...(next !== null
      ? [
          {
            id: 'next-point',
            title: 'Next point',
            keywords: 'open undecided',
            icon: ArrowDown,
            phrases: ['next', 'next one', 'next point'],
            run: () => go({ pointId: next }),
          },
        ]
      : []),
    ...(point
      ? [
          {
            id: 'show-code',
            title: 'Show or hide the files and code',
            keywords: 'diff changes lines',
            hint: 'C',
            icon: Code,
            phrases: ['show code', 'show the code', 'hide the code', 'show changes', 'show files'],
            run: () => toggleCode(point.id),
          },
        ]
      : []),
    {
      id: 'record',
      title: 'Show the record',
      keywords: 'approval export',
      icon: FileCheck2,
      phrases: ['show the record', 'open the record'],
      run: () => openDialog('record'),
    },
    ...(review.approval
      ? [
          {
            id: 'reopen',
            title: 'Reopen this change',
            icon: Undo2,
            ...byHand,
            run: () => void askReopen(actions),
          },
        ]
      : []),
  ];
}

function listed(summary: ReviewSummary, reviewId: string | null): Command[] {
  const { id, title, state } = summary;
  // Changes can have the same title.
  const detail = dateTime(summary.createdAt);
  const remove: Command = {
    id: `delete-${id}`,
    title: `Delete ${title}`,
    detail,
    keywords: 'remove',
    icon: Trash2,
    danger: true,
    notOnCall: true,
    run: () => void askDelete(summary),
  };
  if (id === reviewId) return [remove];
  return [
    {
      id: `review-${id}`,
      title: `Open ${title}`,
      detail,
      keywords: 'switch review',
      hint: STATE_WORDS[state],
      icon: GitPullRequestArrow,
      run: () => openReview(id),
    },
    remove,
  ];
}
