import { create } from 'zustand';
import { cancelAiTask, startAiTask, useAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';
import type { PartsDraft } from '@p32/core';

export const usePartsDialog = create<{ open: 'add' | 'draft' | null }>(() => ({ open: null }));

const TASK = 'parts';
export const useDraft = () => useAiTask<PartsDraft>(TASK);

export const askDraft = (model: string | undefined): Promise<void> =>
  startAiTask(TASK, (signal) => api.draftParts(model ? { model } : {}, signal));

export function closeParts(): void {
  cancelAiTask(TASK);
  usePartsDialog.setState({ open: null });
}
