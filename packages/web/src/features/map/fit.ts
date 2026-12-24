import type { Point } from '@p32/core';
import type { Rect, View } from './geometry.ts';

interface Room {
  width: number;
  height: number;
}

/** Free space around the map, and around what lies on top of it. */
const GAP = 16;

const onScreen = (box: Rect, { x, y, zoom }: View): Rect => ({
  x: box.x * zoom + x,
  y: box.y * zoom + y,
  width: box.width * zoom,
  height: box.height * zoom,
});

export const touches = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

/**
 * Shows all boxes as large as possible without one lying under the things on top of the map, such
 * as the legend. It tries to leave out each side they are on, and keeps the largest free result.
 */
export function fitView(
  boxes: Rect[],
  room: Room,
  covers: Rect[],
  [minZoom, maxZoom]: [number, number],
  /** Corners of the lines. They must be on screen, but the legend may lie over a line. */
  corners: Point[] = [],
): View {
  const all = [...boxes, ...corners.map((point) => ({ ...point, width: 0, height: 0 }))];
  const left = Math.min(...all.map((box) => box.x));
  const top = Math.min(...all.map((box) => box.y));
  const width = Math.max(...all.map((box) => box.x + box.width)) - left;
  const height = Math.max(...all.map((box) => box.y + box.height)) - top;

  const isLow = (cover: Rect) => cover.y + cover.height / 2 > room.height / 2;
  const isRight = (cover: Rect) => cover.x + cover.width / 2 > room.width / 2;
  const low = covers.filter(isLow);
  const side = {
    top: Math.max(0, ...covers.filter((c) => !isLow(c)).map((c) => c.y + c.height)),
    bottom: Math.max(0, ...low.map((c) => room.height - c.y)),
    left: Math.max(0, ...low.filter((c) => !isRight(c)).map((c) => c.x + c.width)),
    right: Math.max(0, ...low.filter(isRight).map((c) => room.width - c.x)),
  };
  const place = (free: typeof side): View => {
    const inner = {
      width: room.width - free.left - free.right - 2 * GAP,
      height: room.height - free.top - free.bottom - 2 * GAP,
    };
    const zoom = Math.max(minZoom, Math.min(maxZoom, inner.width / width, inner.height / height));
    // What does not fit starts at the top left, so the beginning can be read.
    const spare = (space: number, size: number) => Math.max(0, (space - size * zoom) / 2);
    return {
      x: free.left + GAP + spare(inner.width, width) - left * zoom,
      y: free.top + GAP + spare(inner.height, height) - top * zoom,
      zoom,
    };
  };
  const isFree = (view: View) =>
    boxes.every((box) => {
      const shown = onScreen(box, view);
      return (
        shown.x >= 0 &&
        shown.y >= 0 &&
        shown.x + shown.width <= room.width &&
        shown.y + shown.height <= room.height &&
        !covers.some((cover) => touches(shown, cover, GAP / 2))
      );
    });
  const either = (size: number) => (size > 0 ? [0, size] : [0]);
  const views = either(side.top).flatMap((t) =>
    either(side.bottom).flatMap((b) =>
      either(side.left).flatMap((l) =>
        either(side.right).map((r) => place({ top: t, bottom: b, left: l, right: r })),
      ),
    ),
  );
  const best = views
    .filter(isFree)
    .reduce<View | null>((found, view) => (found && found.zoom >= view.zoom ? found : view), null);
  return best ?? place({ ...side, left: 0, right: 0 });
}

/** Moves the map up or down when something on top of it lies over the box. */
export function uncovered(box: Rect, view: View, room: Room, covers: Rect[]): View {
  const shown = onScreen(box, view);
  const cover = covers.find((one) => touches(shown, one));
  if (!cover) return view;
  const isLow = cover.y + cover.height / 2 > room.height / 2;
  const move = isLow
    ? cover.y - GAP - (shown.y + shown.height)
    : cover.y + cover.height + GAP - shown.y;
  return { ...view, y: view.y + move };
}
