import type { Feature } from '../../plugins/types.ts';
import { ChangeScreen } from './ChangeScreen.tsx';
import { useChangeCommands } from './commands.ts';
import { ReviewDialogs } from './ReviewDialogs.tsx';

/** The page where the person decides on a change, starts one, and reads its record. */
export const change: Feature = {
  id: 'change',
  parts: [
    { id: 'change-screen', slot: 'change', Component: ChangeScreen },
    { id: 'change-dialogs', slot: 'overlay', Component: ReviewDialogs },
  ],
  useActions: useChangeCommands,
};
