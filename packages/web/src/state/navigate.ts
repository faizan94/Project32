import {
  ancestors,
  type Box,
  filesUnder,
  type Floor,
  type MapIndex,
  type Part,
  ROOT_ID,
} from '@p32/core';
import { holderIn, holdsFolders, isMadeUp, wholeFolder } from './folders.ts';
import { go, type Place, usePlace } from './place.ts';
import { startPlace } from './url.ts';

type View = Pick<Place, 'floor' | 'viewId'>;

/** Goes up from a group until folders show. */
export function architectureView(index: MapIndex, start: string): string {
  let id = start;
  while (id !== ROOT_ID && !holdsFolders(index, id)) id = index.byId.get(id)?.parentId ?? ROOT_ID;
  return id;
}

/** The floor a group's inside belongs to. */
export const floorInside = (index: MapIndex, id: string): Floor =>
  holdsFolders(index, id) || filesUnder(index, id).length === 0 ? 'architecture' : 'code';

/** What to show for the inside of a group. */
function viewInside(index: MapIndex, id: string): View {
  const floor = floorInside(index, id);
  return { floor, viewId: floor === 'code' ? wholeFolder(index, id) : id };
}

/** Where a box can be seen. Files are on the code floor, folders on the architecture floor. */
function viewHolding(index: MapIndex, box: Box): View {
  const parentId = box.parentId ?? ROOT_ID;
  if (box.kind === 'file') return { floor: 'code', viewId: wholeFolder(index, parentId) };
  const view = viewInside(index, parentId);
  return view.floor === 'architecture' ? view : viewInside(index, box.id);
}

/** Changes the floor and stays in the same folder. */
export function placeForFloor(index: MapIndex, floor: Floor, place: Place): Partial<Place> {
  if (floor === 'business') return { floor };
  if (floor === 'code') return { floor, viewId: wholeFolder(index, place.viewId) };
  const selected = place.selection?.kind === 'box' ? index.byId.get(place.selection.id) : undefined;
  const viewId = architectureView(index, place.viewId);
  // A selected part stays selected, so its folders light up.
  if (selected?.kind === 'part') return { floor, viewId };
  // The selected file, or the folder just left, is inside one of the boxes here.
  const id =
    (selected && holderIn(index, viewId, selected.id)) ?? holderIn(index, viewId, place.viewId);
  if (!id || id === selected?.id) return { floor, viewId };
  return { floor, viewId, selection: { kind: 'box', id } };
}

/** What to change when the floor cannot show the open group. null when all is well. */
export function repairPlace(index: MapIndex, place: Place): Partial<Place> | null {
  if (place.floor === 'business') return null;
  const viewId = index.byId.get(place.viewId)?.kind === 'group' ? place.viewId : ROOT_ID;
  // At the top there is no folder around it to show, so the map says there are no folders.
  const stays = place.floor === 'code' || viewId === ROOT_ID;
  const floor = stays ? place.floor : floorInside(index, viewId);
  return floor === place.floor && viewId === place.viewId ? null : { floor, viewId };
}

/**
 * A link can name a box without the group it is in. Gives the group, so the box is on the map.
 * A link that also names a group or a floor is left alone.
 */
export function placeOnLoad(index: MapIndex, place: Place): Partial<Place> | null {
  const { floor, viewId, selection } = place;
  if (floor !== startPlace.floor || viewId !== startPlace.viewId) return null;
  const box = selection?.kind === 'box' ? index.byId.get(selection.id) : undefined;
  return box?.parentId ? viewHolding(index, box) : null;
}

/** The person looks at all files of a folder and its subfolders, and wants to keep doing so. */
const isAmongFiles = (index: MapIndex, place: Place): boolean =>
  place.floor === 'code' && holdsFolders(index, place.viewId);

/** Opens a group and shows what is inside. */
export function enterGroup(index: MapIndex, id: string): void {
  const view: View = isAmongFiles(index, usePlace.getState())
    ? { floor: 'code', viewId: wholeFolder(index, id) }
    : viewInside(index, id);
  go({ ...view, selection: null });
}

/**
 * Where the code of a part is: inside its folder, or at its file. With several of them it is the
 * folder around them all, and the part stays selected, so its boxes light up there.
 */
export function placeOfPart(index: MapIndex, id: string, part: Part | undefined): Partial<Place> {
  const covers = new Set(part?.covers);
  const boxes = [...index.byId.values()].filter(
    (box) => box.id !== ROOT_ID && box.kind !== 'part' && !isMadeUp(box) && covers.has(box.path),
  );
  const [first, ...others] = boxes;
  if (first && others.length === 0)
    return first.kind === 'file'
      ? { ...viewHolding(index, first), selection: { kind: 'box', id: first.id }, tool: 'code' }
      : { ...viewInside(index, first.id), selection: null };
  const around = first ? ancestors(index, first.id).map((box) => box.id) : [];
  const shared = around.filter((folder) =>
    others.every((box) => ancestors(index, box.id).some((one) => one.id === folder)),
  );
  return { ...viewInside(index, shared.at(-1) ?? ROOT_ID), selection: { kind: 'box', id } };
}

/** Goes up to the next folder and, on the architecture floor, selects the group just left. The top leads Home. */
export function goUp(index: MapIndex, place: Place): void {
  const parentId = index.byId.get(place.viewId)?.parentId;
  if (place.floor === 'business') return;
  if (!parentId) return go({ floor: 'business', selection: null });
  const viewId = architectureView(index, parentId);
  if (isAmongFiles(index, place)) return go({ floor: 'code', viewId, selection: null });
  const id = holderIn(index, viewId, place.viewId);
  go({
    floor: floorInside(index, viewId),
    viewId,
    selection: id ? { kind: 'box', id } : null,
  });
}

/** Moves the map to where a box can be seen and selects it. */
export function revealBox(
  index: MapIndex,
  id: string,
  extra: { path?: string; tool?: string } = {},
): void {
  const box = index.byId.get(id);
  if (!box) return;
  const { path, tool } = extra;
  const place: Partial<Place> = {
    selection: { kind: 'box', id, ...(path ? { path } : {}) },
    ...(tool ? { tool } : {}),
  };
  if (box.kind === 'part') return go({ ...place, floor: 'business', viewId: ROOT_ID });
  go({ ...place, ...viewHolding(index, box) });
}
