import {
  RESULT_WORDS,
  REST_PART,
  ROOT_ID,
  VERDICT_WORDS,
  WORKTREE,
  ancestors,
  applyOverlay,
  changedFilesUnder,
  doubtWord,
  filesUnder,
  indexMap,
  kindOf,
  partOf,
  partsView,
  viewAt,
  type Box,
  type FileChange,
  type MapDoc,
  type Review,
} from '@p32/core';
import { missing } from '../errors.ts';
import type { Project } from '../project.ts';
import { pool } from '../project.ts';

// Rough size limits, in characters, so one box never overfills a request.
const FILE_LIMIT = 40_000;
const GROUP_FILE_LIMIT = 10_000;
const CODE_BUDGET = 90_000;
const PATCH_BUDGET = 90_000;
const LISTED_FILES = 200;

export function clip(text: string, limit: number): string {
  return text.length <= limit
    ? text
    : `${text.slice(0, limit)}\n... (cut, ${text.length - limit} more characters)`;
}

const describe = (box: Box): string =>
  `- ${box.title}${box.path ? ` (${box.path})` : ''}: ${box.fileCount} files, ${box.lineCount} lines` +
  (box.summary ? `. ${box.summary}` : '');

/** The whole map in a few lines: the top boxes and how they connect. */
function overview(map: MapDoc): string {
  const view = viewAt(map, ROOT_ID);
  const title = new Map(view.boxes.map((box) => [box.id, box.title]));
  const lines = view.lines
    .filter((line) => line.kind === 'import')
    .map((line) => `- ${title.get(line.from)} uses ${title.get(line.to)} (${line.weight} imports)`);
  return ['## The whole map', ...view.boxes.map(describe), '', '### Connections', ...lines].join(
    '\n',
  );
}

// Files on the other end of a box's lines whose start is shown, and how much of each.
const NEAR_FILES = 8;
const NEAR_LIMIT = 2_500;

/**
 * The files a box imports or is imported by, outside the box itself, with the start of their code.
 * Without this the AI cannot answer "what happens to the value this returns".
 */
async function connectedFiles(
  project: Project,
  map: MapDoc,
  inside: Box[],
  ref: string,
): Promise<string> {
  const own = new Set(inside.map((file) => file.id));
  const byId = new Map(map.boxes.map((box) => [box.id, box]));
  const found = new Map<string, string>();
  for (const line of map.lines) {
    if (line.kind !== 'import') continue;
    if (own.has(line.from) && !own.has(line.to)) found.set(line.to, 'used by this box');
    else if (own.has(line.to) && !own.has(line.from) && !found.has(line.from))
      found.set(line.from, 'uses this box');
  }
  const near = [...found.keys()]
    .sort()
    .slice(0, NEAR_FILES)
    .flatMap((id) => byId.get(id) ?? []);
  if (near.length === 0) return '';
  const texts = await pool(near, 8, (file) => project.git.fileAt(ref, file.path ?? ''));
  const parts = near.map((file, i) => {
    const text = texts[i];
    const head = `### ${file.path} (${found.get(file.id)})`;
    return text == null
      ? head
      : `${head}\n\`\`\`${file.language ?? ''}\n${clip(text.replace(/\r\n/g, '\n'), NEAR_LIMIT)}\n\`\`\``;
  });
  const more =
    found.size > near.length ? `\n\n... and ${found.size - near.length} more connected files.` : '';
  return `## Connected files (start of each)\n${parts.join('\n\n')}${more}`;
}

/** Who a box uses and who uses it, among the boxes next to it. */
function neighbours(map: MapDoc, box: Box): string {
  if (box.parentId === null) return '';
  const view = viewAt(map, box.parentId);
  const title = new Map(view.boxes.map((b) => [b.id, b.title]));
  const out: string[] = [];
  for (const line of view.lines) {
    const why = line.reason ? `, reason given: ${line.reason}` : '';
    if (line.from === box.id)
      out.push(`- uses ${title.get(line.to)} (${line.kind}, ${line.weight})${why}`);
    if (line.to === box.id)
      out.push(`- is used by ${title.get(line.from)} (${line.kind}, ${line.weight})${why}`);
  }
  return out.length ? ['### Connections of this box', ...out].join('\n') : '';
}

async function code(project: Project, files: Box[], ref: string): Promise<string> {
  const single = files.length === 1;
  const out: string[] = [];
  let used = 0;
  const texts = await pool(files.slice(0, LISTED_FILES), 8, (file) =>
    project.git.fileAt(ref, file.path),
  );
  files.slice(0, LISTED_FILES).forEach((file, i) => {
    const symbols = (file.symbols ?? []).map((s) => `${s.kind} ${s.name}`).join(', ');
    const text = texts[i];
    const head = `### ${file.path} (${file.lineCount} lines)${symbols ? `\nContains: ${symbols}` : ''}`;
    if (text == null || used >= CODE_BUDGET) {
      out.push(head + (text == null ? '' : '\n(code left out to save space)'));
      return;
    }
    const body = clip(text.replace(/\r\n/g, '\n'), single ? FILE_LIMIT : GROUP_FILE_LIMIT);
    used += body.length;
    out.push(`${head}\n\`\`\`${file.language ?? ''}\n${body}\n\`\`\``);
  });
  if (files.length > LISTED_FILES) out.push(`... and ${files.length - LISTED_FILES} more files.`);
  return out.join('\n\n');
}

/** The files a review changed under one box. */
async function changedUnder(
  project: Project,
  review: Review,
  boxId: string,
): Promise<FileChange[]> {
  const diff = await project.reviewDiff(review);
  return changedFilesUnder(diff, indexMap(diff.map), boxId);
}

/** What a part of the product is, what it uses, and which files are in it. */
async function partContext(project: Project, map: MapDoc, box: Box) {
  const parts = await project.homeParts();
  const inPart = (path: string): boolean => (partOf(parts, path)?.id ?? REST_PART) === box.id;
  const { boxes, lines } = partsView(map, parts);
  const title = new Map(boxes.map(({ id, title }) => [id, title]));
  const uses = lines.flatMap(({ from, to }) => [
    ...(from === box.id ? [`- uses ${title.get(to)}`] : []),
    ...(to === box.id ? [`- is used by ${title.get(from)}`] : []),
  ]);
  return {
    inPart,
    text: ['### All parts of the product', ...boxes.map(describe), '### This part', ...uses].join(
      '\n',
    ),
  };
}

/** The points of a change and how they stand. The one that is open comes with its examples. */
export async function pointsContext(
  project: Project,
  review: Review,
  pointId: string | undefined,
): Promise<string> {
  const { points = [], outcomes, standing } = await project.reviewChange(review);
  if (points.length === 0) return '';
  const { examples = [] } = review;
  const rows = points.map((point) => {
    const results = examples
      .filter((example) => example.pointId === point.id)
      .map(({ id }) => RESULT_WORDS[outcomes[id]?.result ?? 'not tried']);
    const decided = standing.open.includes(point.id)
      ? 'not decided'
      : point.decision && VERDICT_WORDS[point.decision.verdict];
    return `- ${point.text} (${decided}; examples: ${results.join(', ') || 'none, so not checked'})`;
  });
  const out = ['## Points of this change', ...rows];
  const open = points.find((point) => point.id === pointId);
  if (!open) return out.join('\n');
  out.push('', `## The point on screen now: ${open.text}`);
  out.push(`- Kind: ${kindOf(open)}`, `- Files: ${open.files.join(', ')}`);
  if (open.worry) out.push(`- ${doubtWord(open)}, an AI guess: ${open.worry}`);
  for (const example of examples.filter((item) => item.pointId === open.id)) {
    const { result, why, base, head } = outcomes[example.id] ?? {};
    const side = (run: typeof head): string =>
      run ? (run.problem ?? JSON.stringify(run.actual)) : 'not run';
    out.push(
      `- Example: ${example.given} Measured: ${example.measure}. Before: ${side(base)} Now: ${side(head)} Result: ${RESULT_WORDS[result ?? 'not tried']}. ${why ?? ''}`,
    );
  }
  return out.join('\n');
}

/** Cuts a diff to size, and a long new file before it pushes the rest out. Names what was cut. */
export function clipPatch(patch: string, files: FileChange[]): { text: string; partly: string[] } {
  const partly = new Set<string>();
  let room = PATCH_BUDGET;
  let text = '';
  for (const part of patch.split(/^(?=diff --git )/m)) {
    const limit = /^new file mode /m.test(part) ? Math.min(room, GROUP_FILE_LIMIT) : room;
    room -= Math.min(part.length, limit);
    if (part.length <= limit) {
      text += part;
      continue;
    }
    text += `${clip(part, limit)}\n`;
    const file = files.find(({ path, oldPath }) =>
      part.startsWith(`diff --git a/${oldPath ?? path} b/${path}\n`),
    );
    // git writes some odd names in another way. Then it can be any of them.
    for (const { path } of file ? [file] : files) partly.add(path);
  }
  return { text, partly: [...partly] };
}

/** The given changed files of a review as text: a list, then the diff. `partly`: files cut short. */
export async function changeText(
  project: Project,
  review: Review,
  files: FileChange[],
): Promise<{ text: string; partly: string[] }> {
  if (files.length === 0) return { text: 'Nothing here changed.', partly: [] };
  const list = files.map((file) => {
    const from = file.oldPath ? ` (was ${file.oldPath})` : '';
    return `- ${file.status} ${file.path}${from} +${file.additions} -${file.deletions}${file.binary ? ' binary' : ''}`;
  });
  const { base, head } = await project.reviewDiff(review);
  const patch = clipPatch(await project.git.patch(base.sha, head.sha, files), files);
  const text = ['### Changed files', ...list, '', '### Diff', '```diff', patch.text, '```'].join(
    '\n',
  );
  return { text, partly: patch.partly };
}

/**
 * The code a script for a change may call: the changed files as they are now, and the files
 * next to them. New files are left out, the diff has them in full.
 */
export async function codeAround(
  project: Project,
  review: Review,
  files: FileChange[],
): Promise<string> {
  const { map, head } = await project.reviewDiff(review);
  const byPath = new Map(files.map((file) => [file.path, file.status]));
  const inside = map.boxes.filter((box) => box.kind === 'file' && byPath.has(box.path));
  const edited = inside.filter((box) => !['added', 'removed'].includes(byPath.get(box.path) ?? ''));
  const [own, near] = await Promise.all([
    code(project, edited, head.sha),
    connectedFiles(project, map, inside, head.sha),
  ]);
  return [own && `## Edited files, as they are after the change\n${own}`, near]
    .filter(Boolean)
    .join('\n\n');
}

/** The map a question is about, with what the person added: of the reviewed change, or of the disk. */
export async function contextMap(project: Project, review: Review | null): Promise<MapDoc> {
  const read = review ? (await project.reviewDiff(review)).map : await project.mapAt();
  const map = applyOverlay(read, await project.store.readOverlay());
  const { boxes } = partsView(map, await project.homeParts());
  return { ...map, boxes: [...boxes, ...map.boxes] };
}

/**
 * Everything the AI needs to talk about one box: the whole map in short,
 * the box, its code, the person's notes, and the change under review if any.
 */
export async function boxContext(
  project: Project,
  boxId: string,
  review: Review | null,
): Promise<string> {
  const overlay = await project.store.readOverlay();
  const map = await contextMap(project, review);
  const index = indexMap(map);
  const box = index.byId.get(boxId);
  if (!box) throw missing('This box is not on the map.');

  const parts: string[] = [`# Project: ${project.name}`, overview(map)];
  const path = [...ancestors(index, box.id), box].map((b) => b.title).join(' > ');
  parts.push(
    `## This box: ${box.title}\nWhere: ${path}\nKind: ${box.kind}, floor: ${box.floor}\n${describe(box)}`,
  );

  const part = box.kind === 'part' ? await partContext(project, map, box) : null;
  if (part) parts.push(part.text);

  const near = neighbours(map, box);
  if (near) parts.push(near);
  // The exact point, so a closed review is answered from the code that was approved.
  const codeRef = review ? (await project.reviewDiff(review)).head.sha : WORKTREE;
  const inside = part
    ? map.boxes.filter((item) => item.kind === 'file' && part.inPart(item.path))
    : filesUnder(index, box.id);
  parts.push(`## Code\n${await code(project, inside, codeRef)}`);
  const connected = await connectedFiles(project, map, inside, codeRef);
  if (connected) parts.push(connected);

  const notes = overlay.notes.filter((note) => note.targetId === box.id);
  if (notes.length) {
    parts.push(
      [
        '## Notes and decisions saved on this box',
        ...notes.map((n) => `- ${n.kind} by ${n.author || 'unknown'}: ${n.text}`),
      ].join('\n'),
    );
  }
  if (review) {
    parts.push(
      `## Change under review: ${review.title}\nIntent given by the reviewer: ${review.intent || '(none)'}`,
    );
    const changed = part
      ? (await project.reviewDiff(review)).files.filter(({ path, oldPath }) =>
          [path, oldPath].some((at) => at !== undefined && part.inPart(at)),
        )
      : await changedUnder(project, review, box.id);
    parts.push((await changeText(project, review, changed)).text);
  }
  return parts.join('\n\n');
}
