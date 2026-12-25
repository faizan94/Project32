import type { Box } from '@p32/core';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import { setText } from './edits.ts';

/** Asks for a new name or description of a box. */
export async function askText(box: Box, field: 'titles' | 'summaries'): Promise<void> {
  const isTitle = field === 'titles';
  const text = await ask({
    title: isTitle ? 'Rename part' : 'Describe part',
    body: isTitle ? 'Only the name on the map changes, not the code.' : undefined,
    confirm: 'Save',
    input: {
      label: isTitle ? 'Name (empty goes back to the original)' : 'What is it for?',
      initial: isTitle ? box.title : box.summary,
    },
  });
  if (text !== null) editOverlay((overlay) => setText(overlay, field, box.id, text));
}
