import { Braces } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { go } from '../../state/place.ts';
import { useTarget } from '../../state/workspace.ts';
import { CodeTool } from './CodeTool.tsx';

function useCodeActions(): Action[] {
  const target = useTarget();
  if (target?.kind !== 'box') return [];
  return [
    {
      id: 'show-code',
      title: 'Show the code',
      group: 'Selected part',
      icon: Braces,
      phrases: ['show code', 'open the code'],
      run: () => go({ tool: 'code' }),
    },
  ];
}

export const code: Feature = {
  id: 'code',
  tools: [
    {
      id: 'code',
      title: 'Code',
      icon: Braces,
      order: 20,
      when: ({ target }) => target.kind === 'box',
      Panel: CodeTool,
    },
  ],
  useActions: useCodeActions,
};
