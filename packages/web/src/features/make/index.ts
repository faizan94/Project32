import { WandSparkles } from 'lucide-react';
import type { Feature } from '../../plugins/types.ts';
import { MakeTool } from './MakeTool.tsx';

export const make: Feature = {
  id: 'make',
  tools: [
    {
      id: 'make',
      title: 'Make',
      icon: WandSparkles,
      order: 60,
      when: ({ target }) => target.kind === 'box' && !target.path,
      Panel: MakeTool,
    },
  ],
};
