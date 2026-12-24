import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import { createLayout, type LayoutInput } from './layout.ts';

const input: LayoutInput = {
  boxes: ['a', 'b', 'c', 'd'].map((id) => ({ id, width: 200, height: 80 })),
  lines: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'c', to: 'a' },
  ],
};

describe('layout', () => {
  it('gives the same positions for the same map, in any order', async () => {
    const first = await createLayout(new ELK())(input);
    const second = await createLayout(new ELK())({
      boxes: input.boxes.toReversed(),
      lines: input.lines.toReversed(),
    });
    expect(second).toEqual(first);
  });
  it('places every box without overlap', async () => {
    const at = Object.values((await createLayout(new ELK())(input)).positions);
    expect(at).toHaveLength(4);
    for (const [i, a] of at.entries()) {
      for (const b of at.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= 200 || Math.abs(a.y - b.y) >= 80).toBe(true);
      }
    }
  });
  it('leads every line around the other boxes', async () => {
    const lines = [...input.lines, { from: 'a', to: 'd' }, { from: 'd', to: 'c' }];
    const { positions, routes } = await createLayout(new ELK())({ ...input, lines });
    expect(Object.keys(routes)).toHaveLength(5);
    for (const [key, points] of Object.entries(routes)) {
      for (const [id, box] of Object.entries(positions)) {
        if (key.split('->').includes(id)) continue;
        for (const [i, to] of points.slice(1).entries()) {
          const from = points[i] ?? to;
          const apart =
            Math.max(from.x, to.x) <= box.x ||
            Math.min(from.x, to.x) >= box.x + 200 ||
            Math.max(from.y, to.y) <= box.y ||
            Math.min(from.y, to.y) >= box.y + 80;
          expect(apart, `${key} and ${id}`).toBe(true);
        }
      }
    }
  });
});
