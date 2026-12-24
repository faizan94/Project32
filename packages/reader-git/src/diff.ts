import type { FileChange } from '@p32/core';
import { withStagedDisk, type Blocked } from './disk.ts';
import { blobText, type FileText } from './files.ts';
import { git, gitFields, type Env } from './run.ts';

const DIFF_ARGS = [
  'diff',
  '--raw',
  '--numstat',
  '--no-abbrev',
  '-z',
  '-M',
  '-l0', // no limit on rename detection, or big moves show as remove plus add
  '--relative',
  '--no-ext-diff',
  '--no-textconv',
  '--no-color',
  '--diff-algorithm=myers',
  '--ignore-submodules=dirty',
];

const STATUS: Record<string, FileChange['status']> = {
  A: 'added',
  C: 'added',
  D: 'removed',
  R: 'renamed',
};

/** What changed between two points, read in one go so the list and the content always match. */
export interface Comparison {
  files: FileChange[];
  /** Content id and mode of each changed file before the change, by its old path. */
  before: Record<string, string>;
  /** The same after the change, by its new path. */
  after: Record<string, string>;
  /** Changed files whose content cannot be shown, with the reason. */
  blocked: Record<string, string>;
  /** What is on disk but not part of the comparison, in words for the person. */
  warnings: string[];
  /** The text on disk of the one file that was asked for. */
  text?: FileText | null;
}

/** Parses `git diff --raw --numstat -z`: all raw records first, then all numstat records. */
function parseDiff(tokens: string[]): Comparison {
  const changes = new Map<string, FileChange>();
  const before = new Map<string, string>();
  const after = new Map<string, string>();
  let i = 0;

  // Raw: ":mode mode sha sha STATUS", path. Renames and copies have old path, new path.
  while (tokens[i]?.startsWith(':')) {
    const [oldMode = '', mode = '', oldSha = '', sha = '', letters = ''] =
      tokens[i++]!.slice(1).split(' ');
    const letter = letters[0]!;
    const twoPaths = letter === 'R' || letter === 'C';
    const oldPath = twoPaths ? tokens[i++] : undefined;
    const path = tokens[i++]!;
    const status = STATUS[letter] ?? 'modified';
    changes.set(path, {
      path,
      ...(status === 'renamed' ? { oldPath } : {}),
      status,
      additions: 0,
      deletions: 0,
      binary: false,
    });
    // The mode is part of it, so making a file runnable counts as a change.
    if (status !== 'added') before.set(oldPath ?? path, `${oldSha}:${oldMode}`);
    if (status !== 'removed') after.set(path, `${sha}:${mode}`);
  }

  // Numstat: "added\tdeleted\tpath". Renames leave path empty, then old path, new path.
  while (i < tokens.length) {
    const [added = '', deleted = '', ...rest] = tokens[i++]!.split('\t');
    let path = rest.join('\t');
    if (path === '') {
      i++;
      path = tokens[i++]!;
    }
    const change = changes.get(path);
    if (!change) continue;
    change.binary = added === '-';
    change.additions = change.binary ? 0 : Number(added);
    change.deletions = change.binary ? 0 : Number(deleted);
  }

  return {
    files: sorted([...changes.values()]),
    before: Object.fromEntries(before),
    after: Object.fromEntries(after),
    blocked: {},
    warnings: [],
  };
}

const sorted = (files: FileChange[]): FileChange[] =>
  files.sort((a, b) => (a.path < b.path ? -1 : 1));

export async function compareCommits(
  root: string,
  base: string,
  head: string,
): Promise<Comparison> {
  return parseDiff(await gitFields(root, [...DIFF_ARGS, base, head, '--']));
}

/** Compares a commit with the files on disk. The text of `path` is from the same moment. */
export function compareDisk(root: string, base: string, path?: string): Promise<Comparison> {
  return withStagedDisk(root, async ({ env, blocked, warnings }) => {
    const args = [...DIFF_ARGS, '--cached', base, '--'];
    const found = withBlocked(parseDiff(await gitFields(root, args, { env })), blocked);
    found.warnings = warnings;
    if (path !== undefined && Object.hasOwn(found.after, path)) {
      found.text = await blobText(root, found.after[path] ?? '', env);
    }
    return found;
  });
}

/** What cannot be read must not vanish from a review. It is listed, with nothing known. */
function withBlocked(found: Comparison, blocked: Blocked[]): Comparison {
  const reasons = new Map(blocked.map(({ path, reason }) => [path, reason]));
  // git calls the files in a folder it cannot open deleted. They are only out of sight.
  for (const file of found.files) {
    const folder = blocked.find(({ path }) => file.path.startsWith(`${path}/`));
    if (folder && file.status === 'removed') reasons.set(file.path, folder.reason);
  }
  const files = new Map(found.files.map((file) => [file.path, file]));
  const tracked = new Set(blocked.filter((item) => item.tracked).map((item) => item.path));
  const after = new Map(Object.entries(found.after));
  for (const path of reasons.keys()) {
    const known = files.get(path);
    // It is still on disk, so it was not removed.
    if (known?.status === 'removed') known.status = 'modified';
    if (!known) {
      const status = tracked.has(path) ? 'modified' : 'added';
      files.set(path, { path, status, additions: 0, deletions: 0, binary: false });
    }
    after.set(path, 'unknown');
  }
  return {
    ...found,
    files: sorted([...files.values()]),
    after: Object.fromEntries(after),
    blocked: Object.fromEntries(reasons),
  };
}

// Windows allows about 32,000 characters on one command line.
const PATHS_PER_CALL = 16_000;

/** Unified diff text for some changed files. */
export async function patchText(
  root: string,
  range: string[],
  files: FileChange[],
  env?: Env,
): Promise<string> {
  const groups: string[][] = [[]];
  let size = 0;
  for (const file of files) {
    // Both ends of a move stay in one call, or git shows a remove and an add.
    const paths = file.oldPath ? [file.oldPath, file.path] : [file.path];
    const length = paths.join(' ').length + 6;
    if (size > 0 && size + length > PATHS_PER_CALL) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1)?.push(...paths);
    size += length;
  }
  const args = [
    'diff',
    '-M',
    '--relative',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv',
    '--src-prefix=a/',
    '--dst-prefix=b/',
  ];
  let text = '';
  for (const paths of groups) {
    if (paths.length > 0) text += await git(root, [...args, ...range, '--', ...paths], { env });
  }
  return text;
}
