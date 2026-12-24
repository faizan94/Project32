import { describe, expect, it } from 'vitest';
import { anchors, neighbor, viewShowing, zoomed } from './geometry.ts';

const at = (id: string, x: number, y: number) => ({ id, x, y, width: 100, height: 50 });

describe('anchors', () => {
  const middle = { from: 0.5, to: 0.5 };
  it('uses the sides that face each other', () => {
    const sides = (x: number, y: number) =>
      anchors(at('a', 0, 0), at('b', x, y), middle).map((anchor) => anchor.side);
    expect(sides(0, 200)).toEqual(['bottom', 'top']);
    expect(sides(0, -200)).toEqual(['top', 'bottom']);
    expect(sides(300, 0)).toEqual(['right', 'left']);
    expect(sides(-300, 0)).toEqual(['left', 'right']);
  });
  it('puts the line where its slot is', () => {
    const [start, end] = anchors(at('a', 0, 0), at('b', 0, 200), { from: 0.25, to: 0.75 });
    expect([start.x, start.y, end.x, end.y]).toEqual([25, 50, 75, 200]);
  });
});

describe('neighbor', () => {
  const boxes = [at('a', 0, 0), at('b', 200, 10), at('c', 0, 200), at('d', 400, 0)];
  it('finds the closest box in a direction', () => {
    expect(neighbor(boxes, 'a', 'ArrowRight')).toBe('b');
    expect(neighbor(boxes, 'a', 'ArrowDown')).toBe('c');
    expect(neighbor(boxes, 'a', 'ArrowLeft')).toBeNull();
  });
});

it('moves the map only as far as needed to show a box', () => {
  const screen = { width: 500, height: 500 };
  const box = at('a', 0, 0);
  expect(viewShowing(box, { x: 50, y: 50, zoom: 1 }, screen)).toBeNull();
  expect(viewShowing(box, { x: 450, y: 50, zoom: 1 }, screen)).toEqual({ x: 376, y: 50, zoom: 1 });
  expect(viewShowing(box, { x: -80, y: 50, zoom: 1 }, screen)).toEqual({ x: 24, y: 50, zoom: 1 });
});

it('zooms around the middle of the screen and stays in its limits', () => {
  const screen = { width: 200, height: 100 };
  const view = zoomed({ x: 0, y: 0, zoom: 1 }, 2, screen, [0.1, 2]);
  expect(view).toEqual({ x: -100, y: -50, zoom: 2 });
  expect(zoomed(view, 2, screen, [0.1, 2])).toEqual(view);
});
