import type { Box } from '@p32/core';
import { StickyNote } from 'lucide-react';
import { useMemo } from 'react';
import type { Action, Feature, Marks } from '../../plugins/types.ts';
import { go } from '../../state/place.ts';
import { useTarget, useWorkspace } from '../../state/workspace.ts';
import { notesOn } from './edits.ts';
import { NotesTool } from './NotesTool.tsx';

function useNoteActions(): Action[] {
  const target = useTarget();
  if (!target) return [];
  const name = target.kind === 'box' ? target.box.title : 'this line';
  return [
    {
      id: 'note',
      title: `Add note to ${name}`,
      group: 'Selected part',
      keywords: 'write decision',
      icon: StickyNote,
      phrases: ['show the notes', 'add a note'],
      run: () => go({ tool: 'notes' }),
    },
  ];
}

function useNoteMarks(boxes: Box[]): Marks {
  const { overlay } = useWorkspace();
  return useMemo(() => {
    const signs: Marks['signs'] = {};
    for (const box of boxes) {
      const count = notesOn(overlay, box.id).length;
      if (count === 0) continue;
      const label = count === 1 ? '1 note' : `${count} notes`;
      signs[box.id] = [{ id: 'notes', label, icon: StickyNote, tone: 'neutral' }];
    }
    return { signs };
  }, [boxes, overlay]);
}

export const notes: Feature = {
  id: 'notes',
  tools: [
    {
      id: 'notes',
      title: 'Notes',
      icon: StickyNote,
      order: 50,
      when: () => true,
      Panel: NotesTool,
    },
  ],
  useActions: useNoteActions,
  useMarks: useNoteMarks,
};
