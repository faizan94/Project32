import { expect, it } from 'vitest';
import type { Rect } from './geometry.ts';
import { plainRows } from './rows.ts';

const boxes = Array.from({ length: 11 }, (_, i) => ({
  id: `${i}`,
  width: 256,
  height: i % 2 ? 76 : 112,
  frame: i < 4 ? 'f' : 'g',
}));
const apart = (a: Rect, b: Rect) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

it('places every box without overlap, with and without frames', () => {
  for (const frames of [undefined, ['f', 'g']]) {
    const result = plainRows({ boxes, lines: [], shape: 'square', ...(frames ? { frames } : {}) });
    const rects = boxes.map((box) => ({ ...box, ...result.positions[box.id]! }));
    for (const [i, a] of rects.entries())
      for (const b of rects.slice(i + 1)) expect(apart(a, b)).toBe(true);
    if (!frames) continue;
    expect(apart(result.frames['f']!, result.frames['g']!)).toBe(true);
    for (const rect of rects) {
      const frame = result.frames[rect.frame]!;
      expect(rect.y + rect.height).toBeLessThan(frame.y + frame.height);
      expect(rect.x + rect.width).toBeLessThan(frame.x + frame.width);
    }
  }
});
