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
      { ...startPlace, floor: 'business' },
      { ...startPlace, floor: 'business', selection: { kind: 'box', id: 'group:img/a&b' } },
      { ...startPlace, reviewId: 'r1', pointId: 'p2' },
    ];
    for (const place of places) expect(fromQuery(toQuery(place))).toEqual(place);
  });
  it('opens the map for a link that names anything on it, and nothing else does', () => {
    for (const link of ['?floor=business', '?floor=attic', '?box=file:a.ts', '?line=a->b'])
      expect(fromQuery(link).floor).toBe('business');
    for (const link of ['', '?review=r1', '?tab=notes']) expect(fromQuery(link).floor).toBeNull();
  });
  it('opens an old link to a folder, which names no floor, on the architecture floor', () => {
    const place = fromQuery('?view=group:src');
    expect(place.floor).toBe('architecture');
    expect(fromQuery(toQuery(place))).toEqual(place);
  });
});
