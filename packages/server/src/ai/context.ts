import {
  ROOT_ID,
  WORKTREE,
  ancestors,
  applyOverlay,
  changedFilesUnder,
  filesUnder,
  indexMap,
  realizedBy,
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
export async function changedUnder(
  project: Project,
  review: Review,
  boxId: string,
): Promise<FileChange[]> {
  const diff = await project.reviewDiff(review);
  return changedFilesUnder(diff, indexMap(diff.map), boxId);
}

/** The given changed files of a review as text: a list, then the diff. */
export async function changeText(
  project: Project,
  review: Review,
  files: FileChange[],
): Promise<string> {
  if (files.length === 0) return 'Nothing here changed.';
  const list = files.map((file) => {
    const from = file.oldPath ? ` (was ${file.oldPath})` : '';
    return `- ${file.status} ${file.path}${from} +${file.additions} -${file.deletions}${file.binary ? ' binary' : ''}`;
  });
  const paths = files.flatMap((file) => (file.oldPath ? [file.oldPath, file.path] : [file.path]));
  const { base, head } = await project.reviewDiff(review);
  let patch = await project.git.patch(base.sha, head.sha, paths);
  if (head.sha === WORKTREE) {
    // New files that git does not track yet are not in the patch. Add their content.
    for (const file of files) {
      if (file.status !== 'added' || file.binary || patch.includes(`b/${file.path}`)) continue;
      const text = await project.git.fileAt(WORKTREE, file.path);
      if (text !== null) patch += `\nNew file ${file.path}:\n${clip(text, GROUP_FILE_LIMIT)}\n`;
    }
  }
  return [
    '### Changed files',
    ...list,
    '',
    '### Diff',
    '```diff',
    clip(patch, PATCH_BUDGET),
    '```',
  ].join('\n');
}

/**
 * Everything the AI needs to talk about one box: the whole map in short,
 * the box, its code, the person's notes, and the change under review if any.
 */
export async function boxContext(
  project: Project,
  boxId: string,
  ref: string | undefined,
  review: Review | null,
): Promise<string> {
  const overlay = await project.store.readOverlay();
  const read = review ? (await project.reviewDiff(review)).map : await project.mapAt(ref);
  const map = applyOverlay(read, overlay);
  const index = indexMap(map);
  const box = index.byId.get(boxId);
  if (!box) throw missing('This box is not on the map.');

  const parts: string[] = [`# Project: ${project.name}`, overview(map)];
  const path = [...ancestors(index, box.id), box].map((b) => b.title).join(' > ');
  parts.push(
    `## This box: ${box.title}\nWhere: ${path}\nKind: ${box.kind}, floor: ${box.floor}\n${describe(box)}`,
  );

  if (box.kind === 'goal') {
    const targets = realizedBy(map, box.id).flatMap((id) => index.byId.get(id) ?? []);
    parts.push(
      [
        '### Carried out by',
        ...(targets.length ? targets.map(describe) : ['(not linked to any box yet)']),
      ].join('\n'),
    );
  } else {
    const near = neighbours(map, box);
    if (near) parts.push(near);
    const codeRef = review ? review.head.ref : ref || WORKTREE;
    parts.push(`## Code\n${await code(project, filesUnder(index, box.id), codeRef)}`);
  }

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
    if (box.kind !== 'goal')
      parts.push(await changeText(project, review, await changedUnder(project, review, box.id)));
  }
  return parts.join('\n\n');
}
