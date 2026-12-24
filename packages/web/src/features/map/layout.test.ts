import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import { createLayout, type LayoutInput, FRAME_TITLE } from './layout.ts';

const input: LayoutInput = {
  shape: 'wide',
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
      ...input,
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
  it.each(['wide', 'square', 'tall'] as const)(
    'leads every line around the other boxes on a %s screen',
    async (shape) => {
      const lines = [...input.lines, { from: 'a', to: 'd' }, { from: 'd', to: 'c' }];
      const { positions, routes } = await createLayout(new ELK())({ ...input, lines, shape });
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
    },
  );
  it('fits a long chain to the shape of the screen', async () => {
    const ids = Array.from({ length: 9 }, (_, i) => `n${i}`);
    const chain = {
      boxes: ids.map((id) => ({ id, width: 256, height: 76 })),
      lines: ids.slice(1).map((to, i) => ({ from: `n${i}`, to })),
    };
    const ratio = async (shape: 'wide' | 'tall') => {
      const { positions } = await createLayout(new ELK())({ ...chain, shape });
      const at = Object.values(positions);
      return Math.max(...at.map(({ x }) => x + 256)) / Math.max(...at.map(({ y }) => y + 76));
    };
    expect(await ratio('wide')).toBeGreaterThan(0.8);
    expect(await ratio('tall')).toBeLessThan(1);
  });
  it('packs boxes without lines into rows', async () => {
    const { positions } = await createLayout(new ELK())({ ...input, lines: [] });
    const at = Object.values(positions);
    expect(new Set(at.map(({ x }) => x)).size).toBeGreaterThan(1);
  });
  it('keeps boxes inside their frame, and frames apart', async () => {
    const boxes = Array.from({ length: 12 }, (_, i) => ({
      id: `${i}`,
      width: 256,
      height: i % 3 ? 76 : 112,
      frame: i < 7 ? 'f' : 'g',
    }));
    const { positions, frames } = await createLayout(new ELK())({
      boxes,
      lines: [],
      frames: ['f', 'g'],
      shape: 'wide',
    });
    for (const { id, frame, width, height } of boxes) {
      const at = positions[id]!;
      const around = frames[frame]!;
      expect(at.x).toBeGreaterThanOrEqual(around.x);
      expect(at.y).toBeGreaterThanOrEqual(around.y + FRAME_TITLE);
      expect(at.x + width).toBeLessThanOrEqual(around.x + around.width);
      expect(at.y + height).toBeLessThanOrEqual(around.y + around.height);
    }
    const [f, g] = [frames['f']!, frames['g']!];
    expect(
      f.x + f.width <= g.x ||
        g.x + g.width <= f.x ||
        f.y + f.height <= g.y ||
        g.y + g.height <= f.y,
    ).toBe(true);
  });
});
