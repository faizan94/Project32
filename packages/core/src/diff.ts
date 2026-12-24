import type { BoxChange, FileChange, MapDiff, RefInfo } from './change.ts';
import type { Box, Line, MapDoc } from './map.ts';
import { fileId, lineId, ROOT_ID } from './map.ts';
import { filesUnder, indexMap, type MapIndex } from './view.ts';

const byId = <T extends { id: string }>(a: T, b: T): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

// Groups a reader adds itself, such as 'Files' and 'Other'. They are not real folders.
const MADE_UP = /(^|\/)~[a-z]+$/;

/**
 * The box that owns a path: its file box, or the deepest group above it.
 * Files a reader skipped (images, lock files) have no box, so their folder owns them.
 */
export function ownerOf(index: MapIndex, path: string): string {
  if (index.byId.has(fileId(path))) return fileId(path);
  let best = ROOT_ID;
  let bestLength = -1;
  for (const box of index.byId.values()) {
    if (box.kind !== 'group' || box.path === '' || MADE_UP.test(box.path)) continue;
    if (path.startsWith(box.path + '/') && box.path.length > bestLength) {
      best = box.id;
      bestLength = box.path.length;
    }
  }
  return best;
}

/** The owner of a path and every box above it, bottom up. */
function ownerChain(index: MapIndex, path: string): string[] {
  const chain: string[] = [];
  let current: string | null = ownerOf(index, path);
  while (current !== null) {
    chain.push(current);
    current = index.byId.get(current)?.parentId ?? null;
  }
  return chain;
}

/** Every box a change touches: where the file is now, and where it came from. */
function touched(index: MapIndex, file: FileChange): Set<string> {
  const ids = new Set(ownerChain(index, file.path));
  if (file.oldPath) for (const id of ownerChain(index, file.oldPath)) ids.add(id);
  return ids;
}

/** Changed files that belong to a box, in path order. A moved file belongs to both ends. */
export function changedFilesUnder(diff: MapDiff, index: MapIndex, boxId: string): FileChange[] {
  return diff.files.filter((file) => touched(index, file).has(boxId));
}

/**
 * Lays the base map and the head map over each other.
 * files is what git reports between the two points, and is the source of truth for file status.
 */
export function diffMaps(
  base: MapDoc,
  head: MapDoc,
  files: FileChange[],
  baseRef: RefInfo,
  headRef: RefInfo,
): MapDiff {
  const baseIndex = indexMap(base);
  const headIndex = indexMap(head);
  const boxes: Box[] = [...head.boxes];
  const present = new Set(boxes.map((box) => box.id));

  // Removed files come from base. Their folder comes too when nothing of it is left.
  const gone = (box: Box): boolean =>
    !present.has(box.id) && filesUnder(baseIndex, box.id).every((f) => !headIndex.byId.has(f.id));
  for (const file of files) {
    if (file.status !== 'removed') continue;
    const box = baseIndex.byId.get(fileId(file.path));
    if (!box || present.has(box.id)) continue;
    let child: Box = { ...box };
    boxes.push(child);
    present.add(child.id);
    let parentId = box.parentId;
    while (parentId !== null) {
      if (present.has(parentId)) break;
      const parent = baseIndex.byId.get(parentId);
      if (!parent) break;
      if (gone(parent)) {
        const copy = { ...parent };
        boxes.push(copy);
        present.add(copy.id);
        child.parentId = copy.id;
        child = copy;
      }
      // A base folder that still has files in head is only a layout difference. Skip it.
      parentId = parent.parentId;
    }
    child.parentId = parentId !== null && present.has(parentId) ? parentId : ROOT_ID;
  }

  // Import lines: follow renames so a moved file does not look like new imports.
  const renamed = new Map<string, string>();
  for (const file of files) {
    if (file.oldPath) renamed.set(fileId(file.oldPath), fileId(file.path));
  }
  const now = (id: string): string => renamed.get(id) ?? id;
  const lines: Line[] = [...head.lines];
  const lineStatus: Record<string, 'added' | 'removed'> = {};
  const headLines = new Set(head.lines.map((line) => line.id));
  const baseLines = new Set<string>();
  for (const line of base.lines) {
    const from = now(line.from);
    const to = now(line.to);
    const id = lineId(from, to, line.kind);
    baseLines.add(id);
    if (headLines.has(id) || !present.has(from) || !present.has(to)) continue;
    lines.push({ ...line, id, from, to });
    lineStatus[id] = 'removed';
  }
  for (const line of head.lines) {
    if (line.kind === 'import' && !baseLines.has(line.id)) lineStatus[line.id] = 'added';
  }

  const map: MapDoc = {
    schema: 1,
    boxes: boxes.sort(byId),
    lines: lines.sort(byId),
    ...(head.gaps && { gaps: head.gaps }),
  };
  const index = indexMap(map);

  // Roll file changes up to every box above them.
  const perBox = new Map<string, FileChange[]>();
  for (const file of files) {
    for (const id of touched(index, file)) {
      const list = perBox.get(id) ?? [];
      list.push(file);
      perBox.set(id, list);
    }
  }
  const boxChanges: Record<string, BoxChange> = {};
  for (const [id, changed] of perBox) {
    const box = index.byId.get(id);
    if (!box) continue;
    // A folder that had files before this change cannot be new or moved as a whole.
    const hadFiles =
      box.kind === 'group' &&
      (baseIndex.byId.has(id) ||
        base.boxes.some((b) => b.kind === 'file' && b.path.startsWith(box.path + '/')));
    boxChanges[id] = summarize(box, changed, index, headIndex.byId.has(id), hadFiles);
  }

  return { base: baseRef, head: headRef, files, map, boxes: boxChanges, lines: lineStatus };
}

const pureMove = (file: FileChange): boolean =>
  file.status === 'renamed' && file.additions + file.deletions === 0;

function summarize(
  box: Box,
  changed: FileChange[],
  index: MapIndex,
  inHead: boolean,
  hadFiles: boolean,
): BoxChange {
  const change: BoxChange = {
    status: 'changed',
    files: changed.length,
    additions: changed.reduce((sum, file) => sum + file.additions, 0),
    deletions: changed.reduce((sum, file) => sum + file.deletions, 0),
  };
  if (!inHead) {
    change.status = 'removed';
    return change;
  }
  // A box is new or moved only when every file in it arrived in this change.
  const arrived = new Set(
    changed
      .filter((f) => f.status === 'added' || f.status === 'renamed')
      .map((f) => fileId(f.path)),
  );
  const inside = filesUnder(index, box.id);
  const allArrived =
    box.id !== ROOT_ID &&
    !hadFiles &&
    inside.length > 0 &&
    inside.every((file) => arrived.has(file.id));
  if (!allArrived || changed.some((file) => file.status === 'removed')) return change;
  if (changed.every(pureMove)) {
    change.status = 'moved';
    const first = changed[0];
    if (first?.oldPath) {
      change.oldPath =
        box.kind === 'file' ? first.oldPath : commonFolder(changed.map((f) => f.oldPath ?? ''));
    }
  } else if (changed.every((file) => file.status === 'added')) {
    change.status = 'added';
  } else if (changed.every((file) => file.status === 'added' || file.status === 'renamed')) {
    // Moved here and edited on the way, or mixed with new files.
    change.status = box.kind === 'file' ? 'changed' : 'added';
    if (box.kind === 'file' && changed[0]?.oldPath) change.oldPath = changed[0].oldPath;
  }
  return change;
}

function commonFolder(paths: string[]): string {
  const parts = paths.map((path) => path.split('/').slice(0, -1));
  const first = parts[0] ?? [];
  let length = first.length;
  for (const other of parts) {
    let i = 0;
    while (i < length && other[i] === first[i]) i += 1;
    length = i;
  }
  return first.slice(0, length).join('/');
}
