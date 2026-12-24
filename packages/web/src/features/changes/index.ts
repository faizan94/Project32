import { FileDiff } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { go } from '../../state/place.ts';
import { useTarget } from '../../state/workspace.ts';
import { ChangesTool } from './ChangesTool.tsx';

function useChangesActions(): Action[] {
  const target = useTarget();
  if (target?.kind !== 'box' || target.changed.length === 0) return [];
  return [
    {
      id: 'show-changes',
      title: 'Show the changes',
      group: 'Selected box',
      icon: FileDiff,
      phrases: ['show changes', 'show the diff'],
      run: () => go({ tool: 'changes' }),
    },
  ];
}

export const changes: Feature = {
  id: 'changes',
  tools: [
    {
      id: 'changes',
      title: 'Changes',
      icon: FileDiff,
      order: 10,
      when: ({ target }) => target.kind === 'box' && target.changed.length > 0,
      Panel: ChangesTool,
    },
  ],
  useActions: useChangesActions,
};
