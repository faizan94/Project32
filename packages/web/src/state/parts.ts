import {
  type Box,
  foldersAsParts,
  indexMap,
  type MapDiff,
  type MapDoc,
  type MapIndex,
  type MapView,
  type Overlay,
  type Part,
  partChanges,
  partsOfChange,
  partsView,
} from '@p32/core';
import { filesByBox } from './changes.ts';

/** The key under which places on the business floor are saved. */
export const BUSINESS_VIEW = 'business';

/** The person's own parts, or the top folders until there are any. The server does the same. */
export const shownParts = (map: MapDoc, overlay: Overlay): Part[] =>
  overlay.parts.length > 0 ? overlay.parts : foldersAsParts(map);

export interface PartsLayer {
  /** The map with a box for each part, so a part can be found and selected like any box. */
  map: MapDoc;
  index: MapIndex;
  /** The boxes of the business floor and the lines between them. */
  partsView: MapView;
}

export function withParts(map: MapDoc, parts: Part[], diff?: MapDiff): PartsLayer {
  const view = partsView(map, parts, diff);
  const all = { ...map, boxes: [...map.boxes, ...view.boxes] };
  return { map: all, index: indexMap(all), partsView: view };
}

/** The change with what it did to each part, next to what it did to folders and files. */
export const withPartChanges = (diff: MapDiff, parts: Part[]): MapDiff => ({
  ...diff,
  boxes: { ...diff.boxes, ...partChanges(diff, parts) },
});

/** Changed files by box id, for parts, folders and files. */
export function changedByBox({ files }: MapDiff, index: MapIndex, parts: Part[]) {
  const found = filesByBox(files, index);
  for (const file of files)
    for (const id of partsOfChange([file], parts)) found.set(id, [...(found.get(id) ?? []), file]);
  return found;
}

/** True when the AI wrote the text on the box and the person did not change it. */
export const isAiText = (
  { overlay, parts }: { overlay: Overlay; parts: Part[] },
  { id, kind }: Box,
): boolean =>
  kind === 'part'
    ? parts.some((part) => part.id === id && part.by === 'ai')
    : (overlay.aiSummaries?.includes(id) ?? false);
