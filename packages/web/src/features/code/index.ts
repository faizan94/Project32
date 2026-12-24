import { Braces } from 'lucide-react';
import type { Feature } from '../../plugins/types.ts';
import { CodeTool } from './CodeTool.tsx';

export const code: Feature = {
  id: 'code',
  tools: [
    {
      id: 'code',
      title: 'Code',
      icon: Braces,
      order: 20,
      when: ({ target }) => target.kind === 'box' && target.box.kind !== 'goal' && !target.path,
      Panel: CodeTool,
    },
  ],
};
