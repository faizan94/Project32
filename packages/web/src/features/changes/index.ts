import { FileDiff } from 'lucide-react';
import type { Feature } from '../../plugins/types.ts';
import { ChangesTool } from './ChangesTool.tsx';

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
};
