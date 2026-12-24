import type { MapView } from '@p32/core';
import { startAiTask } from '../../api/ai.ts';
import { api, errorText } from '../../api/client.ts';
import { editOverlay } from '../../api/overlay.ts';
import { toast } from '../../design/toast.tsx';
import type { FloorView } from './codeFloor.ts';
import { addAiSummaries } from './edits.ts';

export const describeKey = (viewId: string): string => `describe:${viewId}`;

/** The groups to ask about. Empty for goals and for frames, which would need many AI calls. */
export function groupsToDescribe({ boxes, frames }: FloorView): string[] {
  if (frames) return [];
  const parents = boxes.flatMap(({ kind, parentId }) =>
    kind === 'goal' || parentId === null ? [] : [parentId],
  );
  return [...new Set(parents)].toSorted();
}

/** The AI leaves out boxes it cannot tell anything about, so a view is only offered once. */
export function isUndescribed({ boxes }: MapView, aiSummaries: string[] = []): boolean {
  const byAi = new Set(aiSummaries);
  return boxes.some(({ summary }) => summary === '') && !boxes.some(({ id }) => byAi.has(id));
}

/** Lets the AI write one line for each box in the view. */
export const describeBoxes = (
  viewId: string,
  view: FloorView,
  model: string | undefined,
): Promise<void> =>
  startAiTask(describeKey(viewId), async (signal) => {
    try {
      for (const id of groupsToDescribe(view)) {
        const body = { viewId: id, ...(model ? { model } : {}) };
        const { summaries } = await api.describe(body, signal);
        editOverlay((overlay) => addAiSummaries(overlay, summaries));
      }
    } catch (error) {
      if (!signal.aborted) toast(`Could not describe the boxes. ${errorText(error)}`, 'removed');
      throw error;
    }
  });
