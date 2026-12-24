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
  if (overlay[field][boxId] === text) return overlay;
  const others = without(overlay[field], boxId);
  const edited = { ...overlay, [field]: text === '' ? others : { ...others, [boxId]: text } };
  // What the person writes is theirs, so the AI mark goes.
  return field === 'summaries'
    ? { ...edited, aiSummaries: aiIds(overlay).filter((id) => id !== boxId) }
    : edited;
}

const aiIds = ({ aiSummaries = [] }: Overlay): string[] => aiSummaries;

/** Adds lines the AI wrote. A line a person wrote always stays. */
export function addAiSummaries(overlay: Overlay, summaries: Record<string, string>): Overlay {
  const byAi = new Set(aiIds(overlay));
  const added = Object.entries(summaries).filter(
    ([id, text]) => text !== '' && (byAi.has(id) || !Object.hasOwn(overlay.summaries, id)),
  );
  return {
    ...overlay,
    summaries: { ...overlay.summaries, ...Object.fromEntries(added) },
    aiSummaries: [...new Set([...byAi, ...added.map(([id]) => id)])].toSorted(),
  };
}
