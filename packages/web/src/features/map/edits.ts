import { type Line, lineId, type Overlay, type Point } from '@p32/core';

/** The view id under which positions on the business floor are saved. */
export const BUSINESS_VIEW = 'business';

const without = <T>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

/** Saves where boxes are. Boxes that are not on screen now keep their old place. */
export const savePositions = (
  overlay: Overlay,
  viewId: string,
  positions: Record<string, Point>,
): Overlay => {
  const rounded = Object.entries(positions).map(([id, { x, y }]): [string, Point] => [
    id,
    { x: Math.round(x), y: Math.round(y) },
  ]);
  return {
    ...overlay,
    positions: {
      ...overlay.positions,
      [viewId]: { ...overlay.positions[viewId], ...Object.fromEntries(rounded) },
    },
  };
};

export const resetPositions = (overlay: Overlay, viewId: string): Overlay => ({
  ...overlay,
  positions: without(overlay.positions, viewId),
});

/** Adds a line the person drew, or changes its reason when it is already there. */
export function putLink(overlay: Overlay, from: string, to: string, reason: string): Overlay {
  const link: Line = { id: lineId(from, to, 'link'), from, to, kind: 'link', weight: 1, reason };
  return { ...overlay, links: [...overlay.links.filter((line) => line.id !== link.id), link] };
}

export const removeLink = (overlay: Overlay, id: string): Overlay => ({
  ...overlay,
  links: overlay.links.filter((line) => line.id !== id),
  notes: overlay.notes.filter((note) => note.targetId !== id),
});

/** Sets a title or summary. An empty text goes back to what the reader found. */
export function setText(
  overlay: Overlay,
  field: 'titles' | 'summaries',
  boxId: string,
  text: string,
): Overlay {
  const others = without(overlay[field], boxId);
  return { ...overlay, [field]: text === '' ? others : { ...others, [boxId]: text } };
}
