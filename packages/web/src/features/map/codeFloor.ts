import {
  type Box,
  filesUnder,
  type MapDoc,
  type MapIndex,
  type MapView,
  type ViewLine,
} from '@p32/core';
import { insideOf, isMadeUp, MOST_LOOSE_FILES } from '../../state/folders.ts';

/** The files of one folder, inside a frame. */
export interface Section {
  /** The folder. For loose files it is the open group itself. */
  id: string;
  title: string;
  /** False for loose files, which are already in the open group. */
  canOpen: boolean;
  shown: number;
  total: number;
  /** Changed files that are not shown. */
  hiddenChanges: number;
}
export interface FilePlace {
  sectionId: string;
  /** Folder of the file, from the section on. '' when it is directly in it or in its title. */
  folder: string;
}
export interface FloorView extends MapView {
  /** A sentence on a box, by box id. */
  notes?: Record<string, string>;
  /** Set when the files are shown in frames, one per folder. */
  frames?: { sections: Section[]; files: Record<string, FilePlace> };
}

/** Up to this many files of one folder are drawn as a graph with all lines. */
const MOST_IN_GRAPH = 16;
/** About this many files are shown in frames, spread over the folders. */
const MOST_IN_FRAMES = 36;
const LEAST_PER_FOLDER = 4;

type LineStatus = Record<string, 'added' | 'removed'>;

/** The files of a folder and its subfolders, with the lines between them. */
export function codeFloor(
  map: MapDoc,
  index: MapIndex,
  viewId: string,
  changed: ReadonlySet<string> = new Set(),
  lineStatus: LineStatus = {},
): FloorView {
  const { folders, files: loose } = insideOf(index, viewId);
  const groups = [
    { id: viewId, title: 'Other files', canOpen: false, files: loose },
    ...folders.map(({ id, title }) => ({
      id,
      title,
      canOpen: true,
      files: filesUnder(index, id),
    })),
  ].filter(({ files }) => files.length > 0);
  const [first] = groups;
  const uses = importance(map);
  const isGraph = !first || (groups.length === 1 && first.files.length <= MOST_IN_GRAPH);
  if (isGraph) return withLines(map, first?.files ?? [], lineStatus);

  const limit = limitPerFolder(
    folders.map(({ id }) => filesUnder(index, id).length),
    loose.length,
  );
  const shown = groups.map((group) => ({
    group,
    files: pick(group.files, group.canOpen ? limit : MOST_LOOSE_FILES, changed, uses),
  }));
  const all = shown.flatMap(({ files }) => files);
  return {
    ...withLines(map, all, lineStatus),
    frames: {
      sections: shown.map(({ group: { files: every, ...section }, files }) => ({
        ...section,
        shown: files.length,
        total: every.length,
        hiddenChanges: countIn(every, changed) - countIn(files, changed),
      })),
      files: Object.fromEntries(
        shown.flatMap(({ group, files }) =>
          files.map((file) => [
            file.id,
            {
              sectionId: group.id,
              folder: file.title.includes('/')
                ? ''
                : folderFrom(realPath(index, group.id), file.path),
            },
          ]),
        ),
      ),
    },
  };
}

const countIn = (files: Box[], ids: ReadonlySet<string>): number =>
  files.filter(({ id }) => ids.has(id)).length;

/** The highest number of files per folder that keeps the whole view readable. */
export function limitPerFolder(sizes: number[], loose: number): number {
  const total = (limit: number) => sizes.reduce((sum, size) => sum + Math.min(size, limit), loose);
  let limit = LEAST_PER_FOLDER;
  while (limit < Math.max(0, ...sizes) && total(limit + 1) <= MOST_IN_FRAMES) limit += 1;
  return limit;
}

/** How many import lines touch each file. */
function importance({ lines }: MapDoc): Map<string, number> {
  const uses = new Map<string, number>();
  for (const { kind, from, to } of lines) {
    if (kind !== 'import') continue;
    for (const id of [from, to]) uses.set(id, (uses.get(id) ?? 0) + 1);
  }
  return uses;
}

const byPath = (a: Box, b: Box): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

/** Changed files first, then those with the most lines. Shown in the order of their paths. */
function pick(
  files: Box[],
  limit: number,
  changed: ReadonlySet<string>,
  uses: Map<string, number>,
): Box[] {
  return files
    .toSorted(
      (a, b) =>
        Number(changed.has(b.id)) - Number(changed.has(a.id)) ||
        (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) ||
        byPath(a, b),
    )
    .slice(0, limit)
    .toSorted(byPath);
}

/** The path of the closest real folder. */
function realPath(index: MapIndex, id: string): string {
  const box = index.byId.get(id);
  if (!box) return '';
  return isMadeUp(box) && box.parentId ? realPath(index, box.parentId) : box.path;
}

function folderFrom(base: string, path: string): string {
  const inside = base && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : path;
  return inside.slice(0, Math.max(0, inside.lastIndexOf('/')));
}

/** Lines between files need no rolling up. They only get what the review says about them. */
function withLines(map: MapDoc, boxes: Box[], lineStatus: LineStatus): MapView {
  const ids = new Set(boxes.map(({ id }) => id));
  const lines = map.lines
    .filter(({ from, to }) => from !== to && ids.has(from) && ids.has(to))
    .map((line): ViewLine => {
      const change = lineStatus[line.id];
      return change ? { ...line, change } : line;
    });
  return { boxes, lines };
}
