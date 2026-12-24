import type { Overlay } from '@p32/core';
import { toast } from '../design/toast.tsx';
import { api, errorText } from './client.ts';
import { keys, queryClient } from './queries.ts';

const FIRST_RETRY_MS = 2000;
const LONGEST_RETRY_MS = 30_000;

let timer: ReturnType<typeof setTimeout> | undefined;
let saving = false;
let changedWhileSaving = false;
let failures = 0;

function saveLater(delay: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void save(), delay);
}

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
    if (failures > 0) toast('Saved', 'added');
    failures = 0;
  } catch (error) {
    // The edit stays on screen and is tried again. Reading the old file back would lose it.
    if (failures === 0) toast(`Not saved yet, trying again. ${errorText(error)}`, 'removed');
    saveLater(Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** failures));
    failures += 1;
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
  saveLater(delay);
}
