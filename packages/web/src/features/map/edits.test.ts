import { emptyOverlay } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { putLink, removeLink, resetPositions, savePositions, setText } from './edits.ts';

describe('map edits', () => {
  it('saves and resets positions of one view', () => {
    const first = savePositions(emptyOverlay(), 'v', { a: { x: 1.4, y: 2 }, b: { x: 9, y: 9 } });
    const second = savePositions(first, 'v', { a: { x: 3, y: 3 } });
    const both = savePositions(second, 'w', { a: { x: 5, y: 5 } });
    expect(both.positions).toEqual({
      v: { a: { x: 3, y: 3 }, b: { x: 9, y: 9 } },
      w: { a: { x: 5, y: 5 } },
    });
    expect(resetPositions(both, 'v').positions).toEqual({ w: { a: { x: 5, y: 5 } } });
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
