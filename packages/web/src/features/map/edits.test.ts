import { emptyOverlay, lineId, type Overlay } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { removeLink, resetPositions, savePositions, setText } from './edits.ts';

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
  it('deletes a drawn line', () => {
    const id = lineId('a', 'b', 'link');
    const links: Overlay['links'] = [{ id, from: 'a', to: 'b', kind: 'link', weight: 1 }];
    expect(removeLink({ ...emptyOverlay(), links }, id).links).toEqual([]);
  });
  it('takes the AI mark away once a person changes the line', () => {
    const described = {
      ...emptyOverlay(),
      summaries: { a: 'AI', b: 'AI' },
      aiSummaries: ['a', 'b'],
    };
    expect(setText(described, 'summaries', 'a', 'AI').aiSummaries).toEqual(['a', 'b']);
    expect(setText(described, 'summaries', 'a', 'Mine').aiSummaries).toEqual(['b']);
    expect(setText(described, 'titles', 'a', 'Name').aiSummaries).toEqual(['a', 'b']);
  });
  it('clears a title with an empty text', () => {
    const named = setText(emptyOverlay(), 'titles', 'a', 'Billing');
    expect(named.titles).toEqual({ a: 'Billing' });
    expect(setText(named, 'titles', 'a', '').titles).toEqual({});
  });
});
