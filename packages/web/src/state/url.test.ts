import { describe, expect, it } from 'vitest';
import { fromQuery, type Place, startPlace, toQuery } from './url.ts';

describe('place in the URL', () => {
  it('is empty at the start place', () => {
    expect(toQuery(startPlace)).toBe('');
    expect(fromQuery('')).toEqual(startPlace);
  });
  it('comes back the same', () => {
    const places: Place[] = [
      {
        floor: 'code',
        viewId: 'group:src/a b',
        selection: { kind: 'line', id: 'import:group:a->group:b' },
        tool: 'notes',
        reviewId: 'r1',
        pointId: 'p2',
      },
      { ...startPlace, selection: { kind: 'box', id: 'group:img', path: 'img/a&b.png' } },
    ];
    for (const place of places) expect(fromQuery(toQuery(place))).toEqual(place);
  });
  it('ignores an unknown floor', () => {
    expect(fromQuery('?floor=attic').floor).toBe('business');
  });
  it('opens an old link to a folder, which names no floor, on the architecture floor', () => {
    const place = fromQuery('?view=group:src');
    expect(place.floor).toBe('architecture');
    expect(fromQuery(toQuery(place))).toEqual(place);
  });
});
