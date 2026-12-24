import type { Overlay } from '@p32/core';
import { toast } from '../design/toast.tsx';
import { api, errorText } from './client.ts';
import { keys, queryClient } from './queries.ts';

const FIRST_RETRY_MS = 2000;
const LONGEST_RETRY_MS = 30_000;

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | undefined;
/** There is an edit that no save has taken along yet. */
let unsaved = false;
let held = false;
let failures = 0;

function saveLater(delay: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!held) void save();
  }, delay);
}

/** One save at a time. An edit made meanwhile is saved right after. */
function save(): Promise<void> {
  running ??= send().finally(() => {
    running = undefined;
    if (unsaved && failures === 0 && !held) void save();
  });
  return running;
}

async function send(): Promise<void> {
  const overlay = queryClient.getQueryData<Overlay>(keys.overlay);
  if (!overlay || !unsaved) return;
  unsaved = false;
  try {
    await api.saveOverlay(overlay);
    if (failures > 0) toast('Saved', 'added');
    failures = 0;
  } catch (error) {
    unsaved = true;
    // The edit stays on screen and is tried again. Reading the old file back would lose it.
    if (failures === 0) toast(`Not saved yet, trying again. ${errorText(error)}`, 'removed');
    saveLater(Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** failures));
    failures += 1;
  }
}

/**
 * Saves what is left, then sends nothing more until the returned function is called.
 * Throws when an edit cannot be saved.
 */
export async function holdSaving(): Promise<() => void> {
  held = true;
  const resume = () => {
    held = false;
    if (unsaved) saveLater(0);
  };
  await running;
  await save();
  if (unsaved) {
    resume();
    throw new Error('Your last edit of the map could not be saved, so this project stays open.');
  }
  return resume;
}

/**
 * Changes what the person added to the map. Shows at once, then saves.
 * Pass a delay for edits that come in quick bursts, such as dragging.
 */
export function editOverlay(edit: (overlay: Overlay) => Overlay, delay = 0): void {
  if (!queryClient.getQueryData<Overlay>(keys.overlay)) return;
  queryClient.setQueryData<Overlay>(keys.overlay, (overlay) => overlay && edit(overlay));
  unsaved = true;
  saveLater(delay);
}
