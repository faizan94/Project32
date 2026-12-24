import type { Feature } from '../../plugins/types.ts';
import { useReviewCommands } from './commands.ts';
import { FileActions } from './FileActions.tsx';
import { useReviewMarks } from './marks.ts';
import { ReviewDialogs } from './ReviewDialogs.tsx';
import { ReviewMenu } from './ReviewMenu.tsx';
import { ReviewPanel } from './ReviewPanel.tsx';
import { SeenTracker } from './SeenTracker.tsx';
import { SettleBar } from './SettleBar.tsx';

export const review: Feature = {
  id: 'review',
  parts: [
    { id: 'review-menu', slot: 'top-left', Component: ReviewMenu },
    { id: 'review-panel', slot: 'side', Component: ReviewPanel },
    { id: 'review-settle', slot: 'inspector-footer', Component: SettleBar },
    { id: 'review-file', slot: 'file-actions', Component: FileActions },
    { id: 'review-dialogs', slot: 'overlay', Component: ReviewDialogs },
    { id: 'review-seen', slot: 'overlay', Component: SeenTracker },
  ],
  useActions: useReviewCommands,
  useMarks: useReviewMarks,
};
