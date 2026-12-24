import { Lightbulb, ShieldQuestion } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { useAi } from '../../api/ai.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { ExplainButtons } from './ExplainButtons.tsx';
import { ExplainTool } from './ExplainTool.tsx';
import { type Mode, openExplain } from './explain.ts';

function useExplainActions(): Action[] {
  const target = useTarget();
  const reviewId = useWorkspaceOrNull()?.review?.state.review.id;
  const { ready, model } = useAi();
  if (target?.kind !== 'box') return [];
  const { box } = target;
  const start = (mode: Mode) => () => openExplain({ boxId: box.id, mode, reviewId, model }, ready);
  const group = 'Selected box';
  return [
    {
      id: 'explain',
      title: `Explain ${box.title}`,
      group,
      keywords: 'ai what does it do',
      icon: Lightbulb,
      phrases: ['explain this', 'explain this box', 'explain', 'what does this do'],
      run: start('explain'),
    },
    {
      id: 'challenge',
      title: `Challenge ${box.title}`,
      group,
      keywords: 'ai risks questions',
      icon: ShieldQuestion,
      phrases: ['challenge this', 'challenge', 'what are the risks'],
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
  parts: [{ id: 'explain-buttons', slot: 'inspector-actions', Component: ExplainButtons }],
  useActions: useExplainActions,
};
