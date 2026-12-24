import { emptyOverlay, type Note } from '@p32/core';
import { expect, it } from 'vitest';
import { addNote, notesOn, removeNote } from './edits.ts';

const note = (id: string, targetId: string, createdAt: string): Note => ({
  id,
  targetId,
  createdAt,
  targetKind: 'box',
  kind: 'note',
  text: id,
  author: 'me',
});

it('adds, lists newest first and removes notes', () => {
  const all = [
    note('1', 'a', '2026-01-01'),
    note('2', 'a', '2026-01-02'),
    note('3', 'b', '2026-01-03'),
  ];
  const overlay = all.reduce(addNote, emptyOverlay());
  expect(notesOn(overlay, 'a').map((n) => n.id)).toEqual(['2', '1']);
  expect(notesOn(removeNote(overlay, '2'), 'a').map((n) => n.id)).toEqual(['1']);
});
