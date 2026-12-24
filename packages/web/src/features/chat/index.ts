import { MessageCircle } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { go } from '../../state/place.ts';
import { useTarget } from '../../state/workspace.ts';
import { ChatTool } from './ChatTool.tsx';

function useChatActions(): Action[] {
  const target = useTarget();
  if (target?.kind !== 'box') return [];
  return [
    {
      id: 'chat',
      title: `Ask about ${target.box.title}`,
      group: 'Selected box',
      keywords: 'talk chat ai open',
      icon: MessageCircle,
      phrases: ['open the chat', 'ask about this'],
      run: () => go({ tool: 'chat' }),
    },
  ];
}

export const chat: Feature = {
  id: 'chat',
  tools: [
    {
      id: 'chat',
      title: 'Ask',
      icon: MessageCircle,
      order: 40,
      when: ({ target }) => target.kind === 'box',
      Panel: ChatTool,
    },
  ],
  useActions: useChatActions,
};
