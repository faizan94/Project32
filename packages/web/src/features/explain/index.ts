import { Lightbulb, ShieldQuestion } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { useAi } from '../../api/ai.ts';
import { go } from '../../state/place.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { ExplainTool } from './ExplainTool.tsx';
import { type Mode, runExplain, setMode } from './explain.ts';

function useExplainActions(): Action[] {
  const target = useTarget();
  const reviewId = useWorkspaceOrNull()?.review?.state.review.id;
  const { ready, model } = useAi();
  if (target?.kind !== 'box') return [];
  const { box } = target;
  const start = (mode: Mode) => () => {
    setMode(mode);
    go({ tool: 'explain' });
    if (ready) runExplain({ boxId: box.id, mode, reviewId, model });
  };
  const group = 'Selected box';
  return [
    {
      id: 'explain',
      title: `Explain ${box.title}`,
      group,
      keywords: 'ai what does it do',
      icon: Lightbulb,
      run: start('explain'),
    },
    {
      id: 'challenge',
      title: `Challenge ${box.title}`,
      group,
      keywords: 'ai risks questions',
      icon: ShieldQuestion,
      run: start('challenge'),
    },
  ];
}

export const explain: Feature = {
  id: 'explain',
  tools: [
    {
      id: 'explain',
      title: 'Explain',
      icon: Lightbulb,
      order: 30,
      when: ({ target }) => target.kind === 'box',
      Panel: ExplainTool,
    },
  ],
  useActions: useExplainActions,
};
