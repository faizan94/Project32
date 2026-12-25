import { type MapDoc, mergeParts, type Overlay, type Part, REST_PART } from '@p32/core';
import { BUSINESS_VIEW } from '../../state/parts.ts';

export const newPart = (): Part => ({
  id: `part:${crypto.randomUUID()}`,
  title: '',
  summary: '',
  covers: [],
  risky: false,
  by: 'person',
});

/** Older versions let the AI set this mark. Only one the person set counts. */
export const ownMark = (part: Part): Part =>
  part.by === 'person' ? part : { ...part, risky: false };

/** Saves the parts. The others keep their place, and places of boxes that are gone go too. */
function withParts(overlay: Overlay, parts: Part[]): Overlay {
  const ids = new Set([REST_PART, ...parts.map((part) => part.id)]);
  const places = Object.entries(overlay.positions[BUSINESS_VIEW] ?? {});
  const kept = Object.fromEntries(places.filter(([id]) => ids.has(id)));
  return { ...overlay, parts, positions: { ...overlay.positions, [BUSINESS_VIEW]: kept } };
}

/** A folder is in one part, so the others let go of it. An AI part with nothing left goes away. */
export function putIn(parts: Part[], part: Part): Part[] {
  const mine: Part = { ...part, by: 'person' };
  const next = parts.flatMap((old) => {
    if (old.id === part.id) return [mine];
    const covers = old.covers.filter((path) => !part.covers.includes(path));
    if (covers.length === old.covers.length) return [old];
    return covers.length === 0 && old.by === 'ai' ? [] : [{ ...old, covers }];
  });
  return parts.some(({ id }) => id === part.id) ? next : [...next, mine];
}

/**
 * Adds or changes a part. From then on it is the person's.
 * shown: the parts on the map. Until something is saved these are only the folders.
 */
export const putPart = (overlay: Overlay, shown: Part[], part: Part): Overlay =>
  withParts(overlay, putIn(shown, part));

/** Its notes go too. Its code goes to "Everything else". */
export const removePart = (overlay: Overlay, shown: Part[], id: string): Overlay =>
  withParts(
    { ...overlay, notes: overlay.notes.filter(({ targetId }) => targetId !== id) },
    shown.filter((part) => part.id !== id),
  );

/** Saves a corrected draft. The parts the person made or changed before stay as they are. */
export const keepDraft = (overlay: Overlay, map: MapDoc, shown: Part[], drafted: Part[]): Overlay =>
  withParts(overlay, mergeParts(map, shown, drafted));
