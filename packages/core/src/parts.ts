import { z } from 'zod';
import type { BoxChange, FileChange, MapDiff } from './change.ts';
import type { Box, MapDoc } from './map.ts';
import { viewAt, type MapView } from './view.ts';

/** A part of the product, such as "Billing". Code boxes sit under it. */
export const PartSchema = z.object({
  /** Made once and never changed: `part:billing`. Parts made from old goals keep `goal:...`. */
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  /** Folders and files, repo relative. The longest match wins. */
  covers: z.array(z.string()),
  /** An engineer must look at changes here. The person's choice. The AI may suggest it. */
  risky: z.boolean(),
  /** 'person' as soon as the person changed anything. A new draft then leaves it alone. */
  by: z.enum(['ai', 'person']),
});
export type Part = z.infer<typeof PartSchema>;

/** Holds what no part covers, so no file is off the map. Never stored. */
export const REST_PART = 'part:~rest';

/** True when a path is the covered folder or file, or lies in it. '' covers the whole project. */
const covers = (cover: string, path: string): boolean =>
  cover === '' || path === cover || path.startsWith(`${cover}/`);

/** The part a path belongs to. Of two parts that cover the same path, the first one. */
export function partOf(parts: Part[], path: string): Part | null {
  let best: Part | null = null;
  let length = -1;
  for (const part of parts) {
    for (const cover of part.covers) {
      if (cover.length <= length || !covers(cover, path)) continue;
      best = part;
      length = cover.length;
    }
  }
  return best;
}

const partIdOf = (parts: Part[], path: string): string => partOf(parts, path)?.id ?? REST_PART;
const fileBoxes = (map: MapDoc): Box[] => map.boxes.filter((box) => box.kind === 'file');

/** Not a box that is ever drawn. It only holds the parts while the lines are rolled up. */
const TOP = 'part:~top';

/**
 * Parts as boxes (kind 'part', floor 'business') and the code lines between them, rolled up.
 * Give the diff to also mark its lines, and to have a box for a changed file that has none.
 */
export function partsView(
  map: MapDoc,
  parts: Part[],
  diff: Pick<MapDiff, 'files' | 'lines'> = { files: [], lines: {} },
): MapView {
  const files = fileBoxes(map).map((box) => ({ ...box, parentId: partIdOf(parts, box.path) }));
  const uncovered =
    files.some((box) => box.parentId === REST_PART) ||
    diff.files.some((file) => partsTouched(parts, file).includes(REST_PART));
  const rest = { id: REST_PART, title: 'Everything else', summary: '' };
  const boxes = (uncovered ? [...parts, rest] : parts).map(({ id, title, summary }): Box => {
    const inside = files.filter((box) => box.parentId === id);
    return {
      id,
      floor: 'business',
      kind: 'part',
      parentId: TOP,
      title,
      summary,
      path: '',
      fileCount: inside.length,
      lineCount: inside.reduce((sum, box) => sum + box.lineCount, 0),
    };
  });
  const lines = map.lines.filter((line) => line.kind === 'import');
  const view = viewAt({ schema: 1, boxes: [...boxes, ...files], lines }, TOP, diff.lines);
  return { ...view, boxes: view.boxes.map((box) => ({ ...box, parentId: null })) };
}

/** Where a changed file is now, and where it came from. */
const partsTouched = (parts: Part[], { path, oldPath }: FileChange): string[] => [
  ...new Set([path, oldPath].flatMap((at) => (at === undefined ? [] : partIdOf(parts, at)))),
];

/** Ids of the parts a change touches, in the order of the parts. */
export function partsOfChange(files: FileChange[], parts: Part[]): string[] {
  const ids = new Set(files.flatMap((file) => partsTouched(parts, file)));
  return [...parts.map((part) => part.id), REST_PART].filter((id) => ids.has(id));
}

/** What a change did to each part. Only parts that it touches are listed. */
export function partChanges(diff: MapDiff, parts: Part[]): Record<string, BoxChange> {
  const perPart = new Map<string, FileChange[]>();
  for (const file of diff.files)
    for (const id of partsTouched(parts, file)) perPart.set(id, [...(perPart.get(id) ?? []), file]);

  // The map also holds the removed files. What is left of a part is what still stands at head.
  const removed = new Set(diff.files.filter((f) => f.status === 'removed').map((f) => f.path));
  const added = new Set(diff.files.filter((f) => f.status === 'added').map((f) => f.path));
  const standing = new Map<string, Set<string>>();
  const paths = [...fileBoxes(diff.map), ...diff.files].map((item) => item.path);
  for (const path of paths) {
    if (removed.has(path)) continue;
    const id = partIdOf(parts, path);
    standing.set(id, (standing.get(id) ?? new Set()).add(path));
  }

  const statusOf = (id: string, files: FileChange[]): BoxChange['status'] => {
    const left = [...(standing.get(id) ?? [])];
    if (left.length === 0) return 'removed';
    const isNew = left.every((path) => added.has(path)) && files.every((f) => f.status === 'added');
    return isNew ? 'added' : 'changed';
  };
  return Object.fromEntries(
    [...perPart].map(([id, files]) => [
      id,
      {
        status: statusOf(id, files),
        files: files.length,
        additions: files.reduce((sum, file) => sum + file.additions, 0),
        deletions: files.reduce((sum, file) => sum + file.deletions, 0),
      },
    ]),
  );
}

/** The folders with files directly under a path. '' is the top of the project. */
function foldersIn(paths: string[], parent: string): string[] {
  const start = parent === '' ? 0 : parent.length + 1;
  const deeper = paths.flatMap((path) => {
    const end = path.indexOf('/', start);
    return end > 0 && covers(parent, path) ? [path.slice(0, end)] : [];
  });
  return [...new Set(deeper)].sort();
}

/**
 * The top folders, so Home has boxes before any AI ran.
 * A folder such as `src` that holds all the code says nothing, so its own folders take its place.
 */
export function foldersAsParts(map: MapDoc): Part[] {
  const files = fileBoxes(map);
  const paths = files.map((box) => box.path);
  // Only files a reader parsed have symbols, also when there are none in them.
  const code = files.filter((box) => box.symbols).map((box) => box.path);

  let folders = foldersIn(paths, '');
  for (;;) {
    const holders = folders.filter((folder) => code.some((path) => covers(folder, path)));
    const [only] = holders;
    if (only === undefined || holders.length > 1) break;
    const inside = foldersIn(paths, only);
    const held = code.filter((path) => covers(only, path));
    const deeper = held.filter((path) => inside.some((folder) => covers(folder, path)));
    // Going down would put most of its files under no box at all.
    if (deeper.length * 2 < held.length) break;
    folders = folders.flatMap((folder) => (folder === only ? inside : [folder]));
  }
  return folders.map((folder) => ({
    id: `part:${folder}`,
    title: folder.slice(folder.lastIndexOf('/') + 1),
    summary: '',
    covers: [folder],
    risky: false,
    by: 'ai',
  }));
}

/** An id from the title that no other part has, now or before. Notes and positions hang on ids. */
function newPartId(title: string, taken: Set<string>): string {
  const slug =
    title
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.join('-') ?? 'part';
  let id = `part:${slug}`;
  for (let n = 2; taken.has(id); n += 1) id = `part:${slug}-${n}`;
  taken.add(id);
  return id;
}

/**
 * Puts a new AI draft in place of the old AI parts. The person's parts stay, with all they cover.
 * An AI part takes the id of the old one it shares most files with.
 */
export function mergeParts(map: MapDoc, old: Part[], drafted: Part[]): Part[] {
  const kept = old.filter((part) => part.by === 'person');
  const taken = kept.flatMap((part) => part.covers);
  const drafts = drafted
    .map((part) => ({
      ...part,
      covers: part.covers.filter((path) => !taken.some((cover) => covers(cover, path))),
    }))
    .filter((part) => part.covers.length > 0);

  // Files each pair of an old part and a draft share, the biggest first.
  const shared = new Map<string, { from: number; to: number; files: number }>();
  for (const { path } of fileBoxes(map)) {
    const before = partOf(old, path);
    const after = partOf(drafts, path);
    if (!before || !after || before.by === 'person') continue;
    const [from, to] = [old.indexOf(before), drafts.indexOf(after)];
    const pair = shared.get(`${from}:${to}`) ?? { from, to, files: 0 };
    pair.files += 1;
    shared.set(`${from}:${to}`, pair);
  }
  const ids = new Map<number, string>();
  const used = new Set<number>();
  const pairs = [...shared.values()].sort(
    (a, b) => b.files - a.files || a.to - b.to || a.from - b.from,
  );
  for (const { from, to } of pairs) {
    const before = old[from];
    if (!before || used.has(from) || ids.has(to)) continue;
    used.add(from);
    ids.set(to, before.id);
  }

  const known = new Set(old.map((part) => part.id));
  return [
    ...kept,
    ...drafts.map((part, i) => ({ ...part, id: ids.get(i) ?? newPartId(part.title, known) })),
  ];
}
