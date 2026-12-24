import { posix } from 'node:path';
import { groupId, ROOT_ID } from '@p32/core';
import type { Box } from '@p32/core';
import { compareText } from './sort.ts';

/** A level with fewer boxes than this gets its largest groups opened up, one by one. */
const ENOUGH = 6;
/** A level with more boxes than this gets an 'Other' group. */
const MANY = 12;

/** Last path part of the groups we add ourselves. No folder has these names. */
const FILES = '~files';
const OTHER = '~other';

/** With more loose files than this next to folders, they get a 'Files' group. */
const FEW_FILES = 3;

/** A folder or a file, before it is placed on a level. */
interface Node {
  path: string;
  title: string;
  fileCount: number;
  lineCount: number;
  /** Set for files only. */
  file?: Box;
  children: Node[];
}

/** Puts file boxes into a tree of group boxes, using only paths and sizes. */
export function groupFiles(files: Box[]): Box[] {
  const root = buildFolder('', files);
  return [toGroupBox(root, ROOT_ID, null), ...placeLevel(root.children, '')];
}

/** All files must be inside the folder at `path`. */
function buildFolder(path: string, files: Box[]): Node {
  const prefix = path ? `${path}/` : '';
  const children: Node[] = [];
  const folders = new Map<string, Box[]>();
  for (const file of files) {
    const [name = '', ...rest] = file.path.slice(prefix.length).split('/');
    if (rest.length === 0) {
      const { path, title, fileCount, lineCount } = file;
      children.push({ path, title, fileCount, lineCount, file, children: [] });
    } else {
      const inFolder = folders.get(name);
      if (inFolder) inFolder.push(file);
      else folders.set(name, [file]);
    }
  }
  for (const [name, inFolder] of folders)
    children.push(collapseChain(buildFolder(prefix + name, inFolder)));
  return makeGroup(path, posix.basename(path), gatherLooseFiles(children, path));
}

/** Many loose files would hide the folders next to them. */
function gatherLooseFiles(children: Node[], parentPath: string): Node[] {
  const files = children.filter((node) => node.file);
  const folders = children.filter((node) => !node.file);
  if (folders.length === 0 || files.length <= FEW_FILES) return children;
  return [...folders, makeGroup(posix.join(parentPath, FILES), 'Files', files)];
}

function makeGroup(path: string, title: string, children: Node[]): Node {
  const sum = (key: 'fileCount' | 'lineCount') =>
    children.reduce((total, child) => total + child[key], 0);
  return { path, title, children, fileCount: sum('fileCount'), lineCount: sum('lineCount') };
}

/** A folder that only holds one folder adds nothing, so both become one box. */
function collapseChain(folder: Node): Node {
  const [only, ...others] = folder.children;
  if (!only || others.length > 0 || only.file) return folder;
  return { ...only, title: `${folder.title}/${only.title}` };
}

/** Makes the boxes for one level and everything below it. */
function placeLevel(children: Node[], parentPath: string): Box[] {
  const parentId = groupId(parentPath);
  const level = limitLevel(openUpGroups(children), parentPath);
  const titles = uniqueTitles(level, parentPath);
  return level.flatMap((node, index) => {
    const title = titles[index]!;
    if (node.file) return [{ ...node.file, title, parentId }];
    const box = { ...toGroupBox(node, groupId(node.path), parentId), title };
    return [box, ...placeLevel(node.children, node.path)];
  });
}

/**
 * Replaces the largest groups by their children until the level has enough boxes.
 * 'Files' groups are not counted and never opened, they only hold leftovers.
 */
function openUpGroups(children: Node[]): Node[] {
  const count = (nodes: Node[]) => nodes.filter((node) => !isFilesGroup(node)).length;
  let level = children;
  while (count(level) < ENOUGH) {
    const largest = level.filter((node) => !node.file && !isFilesGroup(node)).sort(bySize)[0];
    if (!largest) break;
    level = level.filter((node) => node !== largest).concat(largest.children);
  }
  return level;
}

const isFilesGroup = (node: Node): boolean => posix.basename(node.path) === FILES;

/** Keeps the largest boxes and moves the rest into one 'Other' group. */
function limitLevel(level: Node[], parentPath: string): Node[] {
  if (level.length <= MANY) return level;
  const sorted = level.toSorted(bySize);
  const rest = sorted.splice(MANY - 1);
  return [...sorted, makeGroup(posix.join(parentPath, OTHER), 'Other', rest)];
}

const bySize = (a: Node, b: Node): number =>
  b.lineCount - a.lineCount || compareText(a.path, b.path);

/** Opened groups can bring equal names together. Those show their path instead. */
function uniqueTitles(level: Node[], parentPath: string): string[] {
  const counts = new Map<string, number>();
  for (const { title } of level) counts.set(title, (counts.get(title) ?? 0) + 1);
  return level.map(({ title, path }) => {
    if (counts.get(title) === 1) return title;
    const shown = path.startsWith(`${parentPath}/`) ? path.slice(parentPath.length + 1) : path;
    return shown.replace(FILES, 'Files');
  });
}

const toGroupBox = (node: Node, id: string, parentId: string | null): Box => ({
  id,
  floor: 'architecture',
  kind: 'group',
  parentId,
  title: node.title,
  summary: '',
  path: node.path,
  fileCount: node.fileCount,
  lineCount: node.lineCount,
});
