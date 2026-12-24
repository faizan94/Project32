import type { ReviewState, ReviewSummary } from '@p32/core';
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
  askIntent,
  askReopen,
  askRun,
  askSendBack,
  askSign,
  askTitle,
  checkChange,
} from './questions.ts';
import { toggleCode, openDialog } from './ui.ts';
import { type CurrentPoint, useCurrentPoint } from './useCurrentPoint.ts';
import { type ReviewActions, useReviewActions } from './useReviewActions.ts';
import { signStep } from './words.ts';

const group = 'Change';

/**
 * For steps only the person may take, on the page or in the palette. The server drops a command
 * with danger when the AI picks it. A strict one without phrases is never started by a talk.
 */
const byHand = { strict: true, danger: true } as const;

const say = (text: string): string => {
  toast(text);
  return text;
};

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
      title: 'Start a change',
      group,
      keywords: 'new review branch pull request check',
      icon: Plus,
      phrases: ['start a review', 'new change', 'new review'],
      run: () => openDialog('start'),
    },
    ...(project && !project.plainFolder ? [branches] : []),
    ...(state && !state.review.approval ? openCommands(state, actions, current, ai) : []),
    ...(state ? readCommands(state, actions, current) : []),
    ...(reviewId ? [leave] : []),
    ...reviews.flatMap((summary) => listed(summary, reviewId)),
  ];
}

const branches: Action = {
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
};

const leave: Action = {
  id: 'leave-review',
  title: 'Go back Home',
  group,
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
): Action[] {
  const { review, standing } = state;
  const examples = review.examples?.length ?? 0;
  const { label, verdict } = signStep(state);
  return [
    ...(current.point ? decisions(current) : []),
    ...(examples > 0
      ? [
          {
            id: 'run-examples',
            title: `Run ${plural(examples, 'example')}`,
            group,
            keywords: 'test try check',
            icon: Play,
            ...byHand,
            run: () =>
              void askRun(examples).then((yes) => (yes ? runExamples(review.id) : undefined)),
          },
        ]
      : []),
    ...(verdict === 'approved'
      ? [
          {
            id: 'sign',
            title: label,
            group,
            keywords: 'approve sign off finish',
            icon: Stamp,
            ...byHand,
            run: () => void askSign(actions, state),
          },
        ]
      : [
          {
            id: 'whats-left',
            title: 'What is left before I can sign?',
            group,
            keywords: 'approve sign off open',
            icon: Stamp,
            phrases: ['what is left', 'can i sign'],
            run: () => say(standing.total > 0 ? `${label}.` : 'This change was not checked yet.'),
          },
        ]),
    {
      id: 'send-back-change',
      title: 'Send the whole change back',
      group,
      keywords: 'reject',
      icon: CornerUpLeft,
      ...byHand,
      run: () => void askSendBack(actions, review),
    },
    ...(ai.ready
      ? [
          {
            id: 'check-change',
            title: review.points ? 'Let the AI read this change again' : 'Check this change',
            group,
            keywords: 'ai points examples draft',
            icon: Sparkles,
            askFirst: 'Let the AI read this change?',
            run: () => void checkChange(actions, review, ai.model),
          },
        ]
      : []),
    {
      id: 'edit-intent',
      title: 'Change what I wanted',
      group,
      keywords: 'intent goal meant',
      icon: Pencil,
      run: () => void askIntent(actions, review),
    },
    {
      id: 'rename-review',
      title: 'Rename this change',
      group,
      keywords: 'title',
      icon: Pencil,
      run: () => void askTitle(actions, review.title),
    },
  ];
}

/** The same path as the buttons and keys, so what is not on screen cannot be decided here either. */
const decisions = ({ decide }: CurrentPoint): Action[] => [
  {
    id: 'accept-point',
    title: 'Accept this point',
    group,
    keywords: 'ok yes',
    hint: 'A',
    icon: Check,
    ...byHand,
    run: () => void decide('accepted'),
  },
  {
    id: 'send-back-point',
    title: 'Send this point back',
    group,
    keywords: 'no wrong reject',
    hint: 'B',
    icon: CornerUpLeft,
    ...byHand,
    run: () => void decide('sent back'),
  },
  {
    id: 'engineer-point',
    title: 'Send this point to an engineer',
    group,
    keywords: 'help ask',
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
): Action[] {
  const ids = points.map(({ id }) => id);
  const next = nextOpen(ids, point?.id ?? null, standing.open.length > 0 ? standing.open : ids);
  return [
    ...(next !== null
      ? [
          {
            id: 'next-point',
            title: 'Next point',
            group,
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
            title: 'Show or hide the code',
            group,
            keywords: 'diff files changes',
            hint: 'C',
            icon: Code,
            phrases: ['show code', 'show the code', 'hide the code', 'show changes'],
            run: () => toggleCode(point.id),
          },
        ]
      : []),
    {
      id: 'record',
      title: 'Show the record',
      group,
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
            group,
            icon: Undo2,
            ...byHand,
            run: () => void askReopen(actions),
          },
        ]
      : []),
  ];
}

const STATE = { open: 'open', approved: 'signed', rejected: 'sent back' };

function listed(summary: ReviewSummary, reviewId: string | null): Action[] {
  const { id, title, state } = summary;
  // Changes can have the same title.
  const detail = dateTime(summary.createdAt);
  const remove: Action = {
    id: `delete-${id}`,
    title: `Delete ${title}`,
    detail,
    group,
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
      group,
      keywords: 'switch review',
      hint: STATE[state],
      icon: GitPullRequestArrow,
      run: () => openReview(id),
    },
    remove,
  ];
}
