import { describe, expect, it } from 'vitest';
import { type BoxRect, separate } from './placing.ts';

const at = (id: string, x: number, y: number): BoxRect => ({ id, x, y, width: 100, height: 50 });

describe('separate', () => {
  it('leaves boxes alone when they do not overlap, also when they are close', () => {
    const boxes = [at('a', 0, 0), at('b', 101, 0), at('c', 0, 51)];
    expect(separate(boxes)).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 101, y: 0 },
      c: { x: 0, y: 51 },
    });
  });

  it('keeps the first box and moves the other the shortest way', () => {
    expect(separate([at('a', 0, 0), at('b', 10, 40)])).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 10, y: 74 },
    });
    expect(separate([at('a', 0, 0), at('b', 90, 5)]).b).toEqual({ x: 124, y: 5 });
  });

  it('does not push a box onto a third one', () => {
    const { c } = separate([at('a', 0, 0), at('b', 0, 74), at('c', 0, 30)]);
    expect(c).toEqual({ x: 0, y: -74 });
  });

  it('leaves no overlap in a pile, and gives the same result every time', () => {
    const pile = Array.from({ length: 60 }, (_, i) => at(`${i}`, (i * 37) % 200, (i * 53) % 150));
    const spots = Object.values(separate(pile));
    const clashes = spots.filter((a, i) =>
      spots.slice(i + 1).some((b) => Math.abs(a.x - b.x) < 100 && Math.abs(a.y - b.y) < 50),
    );
    expect(clashes).toEqual([]);
    expect(separate(pile)).toEqual(separate(pile));
    // Boxes that were moved once stay where they are.
    const moved = pile.map((box, i) => ({ ...box, ...spots[i] }));
    expect(Object.values(separate(moved))).toEqual(spots);
  });
});
