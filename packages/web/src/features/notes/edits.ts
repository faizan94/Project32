import type { Note, Overlay } from '@p32/core';

export const addNote = (overlay: Overlay, note: Note): Overlay => ({
  ...overlay,
  notes: [...overlay.notes, note],
});

export const removeNote = (overlay: Overlay, id: string): Overlay => ({
  ...overlay,
  notes: overlay.notes.filter((note) => note.id !== id),
});

/** Newest first. */
export const notesOn = (overlay: Overlay, targetId: string): Note[] =>
  overlay.notes
    .filter((note) => note.targetId === targetId)
    .toSorted((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
