import { describe, expect, it } from 'vitest';
import { fitView, touches, uncovered } from './fit.ts';
import type { Rect, View } from './geometry.ts';

const room = { width: 1000, height: 700 };
const legend: Rect = { x: 50, y: 640, width: 300, height: 45 };
const minimap: Rect = { x: 860, y: 600, width: 128, height: 88 };
const zooms: [number, number] = [0.5, 1.1];
const box = (x: number, y: number): Rect => ({ x, y, width: 256, height: 76 });
const shown = (rect: Rect, { x, y, zoom }: View): Rect => ({
  x: rect.x * zoom + x,
  y: rect.y * zoom + y,
  width: rect.width * zoom,
  height: rect.height * zoom,
});

describe('fitting the map', () => {
  it('never puts a box under the legend or the minimap', () => {
    const boxes = [0, 150, 300, 450, 600].flatMap((y) => [box(0, y), box(400, y), box(800, y)]);
    const view = fitView(boxes, room, [legend, minimap], zooms);
    for (const rect of boxes)
      for (const cover of [legend, minimap]) expect(touches(shown(rect, view), cover)).toBe(false);
  });
  it('uses the whole height when nothing lies in the corners', () => {
    const boxes = [0, 200, 400, 600].map((y) => box(0, y));
    const view = fitView(boxes, room, [legend, minimap], zooms);
    expect(view.zoom).toBeCloseTo((700 - 32) / 676);
  });
  it('shows the top when a map is too tall to read as a whole', () => {
    const boxes = Array.from({ length: 30 }, (_, i) => box(0, i * 100));
    const view = fitView(boxes, room, [legend], zooms);
    expect(view.zoom).toBe(0.5);
    expect(shown(boxes[0]!, view).y).toBe(16);
  });
  it('keeps lines on screen that go around the boxes', () => {
    const view = fitView([box(0, 0)], room, [], zooms, [{ x: 1200, y: 40 }]);
    expect(1200 * view.zoom + view.x).toBeLessThanOrEqual(room.width);
  });
  it('moves the selected box out from under the legend', () => {
    const view = uncovered(box(60, 600), { x: 0, y: 0, zoom: 1 }, room, [legend]);
    expect(touches(shown(box(60, 600), view), legend)).toBe(false);
    const free = { x: 0, y: 0, zoom: 1 };
    expect(uncovered(box(60, 100), free, room, [legend])).toBe(free);
  });
});
