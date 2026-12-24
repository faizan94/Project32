import type { ChangeStatus, FileChange } from '@p32/core';

/** Shared color meanings, so a color says the same thing everywhere. */
export type Tone = 'neutral' | 'accent' | 'added' | 'changed' | 'removed' | 'moved';

export const toneText: Record<Tone, string> = {
  neutral: 'text-soft',
  accent: 'text-accent',
  added: 'text-added',
  changed: 'text-changed',
  removed: 'text-removed',
  moved: 'text-moved',
};

export const toneFill: Record<Tone, string> = {
  neutral: 'bg-hover text-soft',
  accent: 'bg-accent/15 text-accent',
  added: 'bg-added/15 text-added',
  changed: 'bg-changed/15 text-changed',
  removed: 'bg-removed/15 text-removed',
  moved: 'bg-moved/15 text-moved',
};

export const statusTone: Record<ChangeStatus, Tone> = {
  added: 'added',
  changed: 'changed',
  removed: 'removed',
  moved: 'moved',
  unchanged: 'neutral',
};

export const statusLabel: Record<ChangeStatus, string> = {
  added: 'New',
  changed: 'Changed',
  removed: 'Removed',
  moved: 'Moved',
  unchanged: 'Not changed',
};

/** A file's status in the words of the map. Its tone and label come from the two lists above. */
export const fileStatus = {
  added: 'added',
  modified: 'changed',
  removed: 'removed',
  renamed: 'moved',
} as const satisfies Record<FileChange['status'], ChangeStatus>;
