import { emptyOverlay, fileId, type MapDoc, type Note, type Part } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { BUSINESS_VIEW, shownParts } from '../../state/parts.ts';
import { keepDraft, ownMark, putPart, removePart } from './edits.ts';
import { box } from '../../test/boxes.ts';

const part = (title: string, covers: string[], by: Part['by'] = 'ai'): Part => ({
  id: `part:${title}`,
  title,
  summary: '',
  covers,
  risky: false,
  by,
});
const map: MapDoc = {
  schema: 1,
  boxes: ['a/x.ts', 'b/y.ts', 'c/z.ts'].map((path) => box(fileId(path))),
  lines: [],
};
const at = { x: 1, y: 2 };

describe('parts of the product', () => {
  it('starts from the folders, and one edit keeps all of them', () => {
    const shown = shownParts(map, emptyOverlay());
    const [first] = shown;
    if (!first) throw new Error('no folders');
    const next = putPart(emptyOverlay(), shown, { ...first, title: 'Billing' });
    expect(next.parts.map(({ title, by }) => [title, by])).toEqual([
      ['Billing', 'person'],
      ['b', 'ai'],
      ['c', 'ai'],
    ]);
  });
  it('drops an engineer mark the AI set, and keeps one the person set', () => {
    expect(ownMark({ ...part('one', ['a']), risky: true }).risky).toBe(false);
    expect(ownMark({ ...part('one', ['a'], 'person'), risky: true }).risky).toBe(true);
  });
  it('takes a folder from the part that had it', () => {
    const shown = [part('one', ['a', 'b']), part('two', ['c']), part('mine', ['d'], 'person')];
    const next = putPart(emptyOverlay(), shown, part('new', ['b', 'c', 'd']));
    expect(next.parts.map(({ title, covers }) => [title, covers])).toEqual([
      ['one', ['a']],
      ['mine', []],
      ['new', ['b', 'c', 'd']],
    ]);
  });
  it('removes a part with its notes and its place, and moves no other box', () => {
    const note: Note = {
      id: 'n',
      targetId: 'part:one',
      targetKind: 'box',
      kind: 'note',
      text: 'x',
      author: 'me',
      createdAt: '',
    };
    const before = {
      ...emptyOverlay(),
      notes: [note, { ...note, id: 'm', targetId: 'part:two' }],
      positions: { [BUSINESS_VIEW]: { 'part:one': at, 'part:two': at }, other: { b: at } },
    };
    const next = removePart(before, [part('one', ['a']), part('two', ['b'])], 'part:one');
    expect(next.parts.map(({ id }) => id)).toEqual(['part:two']);
    expect(next.notes.map(({ id }) => id)).toEqual(['m']);
    expect(next.positions).toEqual({ [BUSINESS_VIEW]: { 'part:two': at }, other: { b: at } });
  });
  it('keeps the name, the id and the place of a renamed part when a new draft comes', () => {
    const mine = { ...part('a', ['a'], 'person'), title: 'Billing' };
    const before = { ...emptyOverlay(), positions: { [BUSINESS_VIEW]: { 'part:a': at } } };
    const next = keepDraft(
      before,
      map,
      [mine, part('b', ['b'])],
      [part('Money', ['a']), part('Users', ['b', 'c'])],
    );
    expect(next.parts.map(({ id, title }) => [id, title])).toEqual([
      ['part:a', 'Billing'],
      ['part:b', 'Users'],
    ]);
    expect(next.positions[BUSINESS_VIEW]).toEqual({ 'part:a': at });
  });
});
