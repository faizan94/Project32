import { type Box, filesUnder, type MapIndex } from '@p32/core';

/** The reader makes 'Files' and 'Other' groups to keep a level small. They are not real folders. */
export const isMadeUp = (box: Box): boolean => /(^|\/)~(files|other)$/.test(box.path);

/** What a folder holds, looking through the groups the reader made up. */
export function insideOf(index: MapIndex, id: string): { folders: Box[]; files: Box[] } {
  const folders: Box[] = [];
  const files: Box[] = [];
  for (const box of index.children.get(id) ?? []) {
    if (box.kind === 'file') files.push(box);
    else if (isMadeUp(box)) {
      const inner = insideOf(index, box.id);
      folders.push(...inner.folders);
      files.push(...inner.files);
    } else folders.push(box);
  }
  return { folders, files };
}

export const holdsFolders = (index: MapIndex, id: string): boolean =>
  insideOf(index, id).folders.length > 0;

/** The box directly inside a group that holds the given box, or is it. */
export function holderIn(index: MapIndex, groupId: string, id: string): string | null {
  let box = index.byId.get(id);
  while (box && box.parentId !== groupId)
    box = box.parentId === null ? undefined : index.byId.get(box.parentId);
  return box?.id ?? null;
}

/** The code floor shows at most this many files that sit next to the subfolders. */
export const MOST_LOOSE_FILES = 60;

/**
 * The group the code floor opens for a group. A folder without subfolders is shown as a whole,
 * not cut into the reader's made-up groups, unless it is too big for that.
 */
export function wholeFolder(index: MapIndex, id: string): string {
  const box = index.byId.get(id);
  const parentId = box?.parentId;
  if (!box || !parentId || !isMadeUp(box) || holdsFolders(index, parentId)) return id;
  if (filesUnder(index, parentId).length > MOST_LOOSE_FILES) return id;
  return wholeFolder(index, parentId);
}
