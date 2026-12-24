import type { Overlay } from '@p32/core';
import { toast } from '../design/toast.tsx';
import { api, errorText } from './client.ts';
import { keys, queryClient } from './queries.ts';

let timer: ReturnType<typeof setTimeout> | undefined;
let saving = false;
let changedWhileSaving = false;

async function save(): Promise<void> {
  if (saving) {
    changedWhileSaving = true;
    return;
  }
  const overlay = queryClient.getQueryData<Overlay>(keys.overlay);
  if (!overlay) return;
  saving = true;
  try {
    await api.saveOverlay(overlay);
  } catch (error) {
    toast(`Not saved. ${errorText(error)}`, 'removed');
    void queryClient.invalidateQueries({ queryKey: keys.overlay });
  } finally {
    saving = false;
    if (changedWhileSaving) {
      changedWhileSaving = false;
      void save();
    }
  }
}

/**
 * Changes what the person added to the map. Shows at once, then saves.
 * Pass a delay for edits that come in quick bursts, such as dragging.
 */
export function editOverlay(edit: (overlay: Overlay) => Overlay, delay = 0): void {
  if (!queryClient.getQueryData<Overlay>(keys.overlay)) return;
  queryClient.setQueryData<Overlay>(keys.overlay, (overlay) => overlay && edit(overlay));
  clearTimeout(timer);
  timer = setTimeout(() => void save(), delay);
}
