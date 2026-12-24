import type { FileChange } from './change.ts';
import { fileId, type MapDoc } from './map.ts';

const TEST = /(^|\/)(tests?|__tests__|specs?)\/|\.(test|spec)\.[^/]+$/i;
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|cs|rb|php|swift|c|h|cpp|hpp|vue|svelte)$/i;

export const isTest = (path: string): boolean => TEST.test(path);

type Kind = 'code' | 'test' | 'other';

const kindOf = (path: string): Kind => (isTest(path) ? 'test' : CODE.test(path) ? 'code' : 'other');

/**
 * The order to read a change in. A reviewer checks the last files worst, so the order
 * follows meaning, not the alphabet: what others build on comes first, then its users,
 * each test right after the code it tests, and docs and config at the end.
 * Only the map's import lines decide it, so the same change always gives the same order.
 */
export function readingOrder(map: MapDoc, files: FileChange[]): string[] {
  const paths = files.map((file) => file.path).sort();
  const changed = new Set(paths);
  // For each changed file: the changed files it imports.
  const uses = new Map<string, string[]>(paths.map((path) => [path, []]));
  for (const line of map.lines) {
    if (line.kind !== 'import') continue;
    const from = line.from.replace(/^file:/, '');
    const to = line.to.replace(/^file:/, '');
    if (from !== to && changed.has(from) && changed.has(to)) uses.get(from)?.push(to);
  }
  for (const list of uses.values()) list.sort();

  const known = new Set(map.boxes.map((box) => box.id));
  const code = paths.filter((path) => kindOf(path) === 'code');
  const tests = paths.filter((path) => kindOf(path) === 'test');
  const other = paths.filter((path) => kindOf(path) === 'other');

  // Depth first, so a file comes after everything it imports. A loop is cut where it is met.
  const ordered: string[] = [];
  const state = new Map<string, 'open' | 'done'>();
  const visit = (path: string): void => {
    if (state.has(path)) return;
    state.set(path, 'open');
    for (const next of uses.get(path) ?? []) if (kindOf(next) === 'code') visit(next);
    state.set(path, 'done');
    ordered.push(path);
  };
  // Removed files have no box and no lines. They go after the code that is still there.
  code.filter((path) => known.has(fileId(path))).forEach(visit);
  code.filter((path) => !known.has(fileId(path))).forEach(visit);

  // A test goes right after the last file it tests, or after all code when it tests none here.
  const place = new Map(ordered.map((path, index) => [path, index]));
  const after = new Map<number, string[]>();
  for (const test of tests) {
    const subjects = (uses.get(test) ?? []).map((path) => place.get(path) ?? -1);
    const at = subjects.length > 0 ? Math.max(...subjects) : -1;
    const key = at >= 0 ? at : ordered.length - 1;
    after.set(key, [...(after.get(key) ?? []), test]);
  }
  const out: string[] = [];
  if (ordered.length === 0) out.push(...tests);
  ordered.forEach((path, index) => out.push(path, ...(after.get(index) ?? [])));
  return [...out, ...other];
}
