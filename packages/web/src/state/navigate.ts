import { type Box, type Floor, type MapIndex, ROOT_ID } from '@p32/core';
import { go, type Place } from './place.ts';

const childrenOf = (index: MapIndex, id: string): Box[] => index.children.get(id) ?? [];
const holds = (index: MapIndex, id: string, kind: Box['kind']): boolean =>
  childrenOf(index, id).some((box) => box.kind === kind);

/** The closest group at or above the start. */
export function groupAt(index: MapIndex, id: string): string {
  const box = index.byId.get(id);
  if (box?.kind === 'group') return box.id;
  return box?.parentId ?? ROOT_ID;
}

/** Goes down from a group until files show. Takes the biggest group at each step. */
export function codeView(index: MapIndex, start: string): string {
  let id = groupAt(index, start);
  while (!holds(index, id, 'file')) {
    const [biggest] = childrenOf(index, id).toSorted(
      (a, b) => b.lineCount - a.lineCount || (a.id < b.id ? -1 : 1),
    );
    if (!biggest) break;
    id = biggest.id;
  }
  return id;
}

/** Goes up from a group until other groups show. */
export function architectureView(index: MapIndex, start: string): string {
  let id = groupAt(index, start);
  while (id !== ROOT_ID && !holds(index, id, 'group')) id = index.byId.get(id)?.parentId ?? ROOT_ID;
  return id;
}

/** The floor a group's inside belongs to. */
export const floorInside = (index: MapIndex, id: string): Floor =>
  holds(index, id, 'group') || !holds(index, id, 'file') ? 'architecture' : 'code';

export function placeForFloor(index: MapIndex, floor: Floor, place: Place): Partial<Place> {
  if (floor === 'business') return { floor };
  if (floor === 'architecture') return { floor, viewId: architectureView(index, place.viewId) };
  const selected = place.selection?.kind === 'box' ? index.byId.get(place.selection.id) : undefined;
  return {
    floor,
    viewId: codeView(index, selected?.kind === 'group' ? selected.id : place.viewId),
  };
}

/** What to change when the floor does not hold the open group. null when all is well. */
export function repairPlace(index: MapIndex, place: Place): Partial<Place> | null {
  if (place.floor === 'business') return null;
  const viewId = index.byId.get(place.viewId)?.kind === 'group' ? place.viewId : ROOT_ID;
  const floor =
    place.floor === 'code' && holds(index, viewId, 'file') ? 'code' : floorInside(index, viewId);
  return floor === place.floor && viewId === place.viewId ? null : { floor, viewId };
}

/** Opens a group and shows what is inside. */
export const enterGroup = (index: MapIndex, id: string): void =>
  go({ floor: floorInside(index, id), viewId: id, selection: null });

/** Goes one group up and selects the group just left. */
export function goUp(index: MapIndex, place: Place): void {
  const parentId = index.byId.get(place.viewId)?.parentId;
  if (place.floor === 'business' || !parentId) return;
  go({
    floor: floorInside(index, parentId),
    viewId: parentId,
    selection: { kind: 'box', id: place.viewId },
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
  if (box.kind === 'goal') return go({ ...place, floor: 'business' });
  const viewId = box.parentId ?? ROOT_ID;
  go({ ...place, viewId, floor: floorInside(index, viewId) });
}
