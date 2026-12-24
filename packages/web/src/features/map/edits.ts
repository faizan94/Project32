import type { Overlay, Point } from '@p32/core';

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
  if (overlay[field][boxId] === text) return overlay;
  const others = without(overlay[field], boxId);
  const edited = { ...overlay, [field]: text === '' ? others : { ...others, [boxId]: text } };
  // What the person writes is theirs, so the AI mark goes.
  return field === 'summaries'
    ? {
        ...edited,
        ...(overlay.aiSummaries && {
          aiSummaries: overlay.aiSummaries.filter((id) => id !== boxId),
        }),
      }
    : edited;
}
