import { CircleHelp } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { HintRow, useHint } from './HintRow.tsx';

const useHintActions = (): Action[] => [
  {
    id: 'show-hint',
    title: 'Show the first steps',
    group: 'App',
    keywords: 'help start how hint',
    icon: CircleHelp,
    run: () => void useHint.setState({ closed: false }),
  },
];

export const firstRun: Feature = {
  id: 'first-run',
  parts: [{ id: 'first-run-hint', slot: 'banner', Component: HintRow }],
  useActions: useHintActions,
};
