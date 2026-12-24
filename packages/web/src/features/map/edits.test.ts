import { emptyOverlay } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { moveBox, putLink, removeLink, resetPositions, setText } from './edits.ts';

describe('map edits', () => {
  it('saves and resets positions of one view', () => {
    const moved = moveBox(moveBox(emptyOverlay(), 'v', 'a', { x: 1.4, y: 2 }), 'w', 'a', {
      x: 5,
      y: 5,
    });
    expect(moved.positions).toEqual({ v: { a: { x: 1, y: 2 } }, w: { a: { x: 5, y: 5 } } });
    expect(resetPositions(moved, 'v').positions).toEqual({ w: { a: { x: 5, y: 5 } } });
  });
  it('keeps one link per pair and direction', () => {
    const twice = putLink(putLink(emptyOverlay(), 'a', 'b', 'old'), 'a', 'b', 'new');
    expect(twice.links).toHaveLength(1);
    expect(twice.links[0]).toMatchObject({ id: 'link:a->b', reason: 'new' });
    expect(removeLink(twice, 'link:a->b').links).toEqual([]);
  });
  it('clears a title with an empty text', () => {
    const named = setText(emptyOverlay(), 'titles', 'a', 'Billing');
    expect(named.titles).toEqual({ a: 'Billing' });
    expect(setText(named, 'titles', 'a', '').titles).toEqual({});
  });
});
