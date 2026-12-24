import { posix } from 'node:path';
import stripJsonComments from 'strip-json-comments';
import { compareText } from './sort.ts';

/**
 * Finds the listed file an import points to. Undefined when it is external.
 * Null when it must be a file of the project, but none was found.
 */
export type Resolve = (fromPath: string, specifier: string) => string | null | undefined;

type FindFile = (path: string) => string | undefined;
type Json = Record<string, unknown>;

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.d.ts', '.json'];
/** TypeScript lets you write the built name (.js) for the source file (.ts). */
const SOURCE_EXTENSIONS: Record<string, string[]> = {
  '.js': ['.ts', '.tsx', '.d.ts'],
  '.jsx': ['.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

const isPackageFile = (path: string) => posix.basename(path) === 'package.json';
const isAliasFile = (path: string) => /^[tj]sconfig[^/]*\.json$/.test(posix.basename(path));
/** Files whose text the resolver needs. */
export const isConfigFile = (path: string): boolean => isPackageFile(path) || isAliasFile(path);

/** configs holds the text of every config file, by path. */
export function createResolver(paths: string[], configs: Map<string, string>): Resolve {
  const findFile = fileFinder(new Set(paths));
  const packages = readPackages(configs);
  const aliases = readAliases(configs);

  return (fromPath, specifier) => {
    // Bundlers allow suffixes such as './logo.svg?url'.
    const target = specifier.replace(/\?.*$/, '');
    if (/^\.\.?(\/|$)/.test(target))
      return findFile(posix.join(posix.dirname(fromPath), target)) ?? null;
    const alias = resolveAlias(aliases, fromPath, target, findFile);
    const found = alias ?? resolvePackage(packages, target, findFile);
    if (found) return found;
    // No package can have a name like the last ones, so they are short names for the project's files.
    const own = alias === null || found === null || /^(#|\/|[@~]\/)/.test(target);
    return own ? null : undefined;
  };
}

function fileFinder(files: Set<string>): FindFile {
  return (path) => {
    const clean = posix.normalize(path).replace(/\/$/, '');
    const extension = posix.extname(clean);
    const stem = clean.slice(0, clean.length - extension.length);
    return [
      clean,
      ...(SOURCE_EXTENSIONS[extension] ?? []).map((source) => stem + source),
      ...EXTENSIONS.map((added) => clean + added),
      ...EXTENSIONS.map((added) => posix.join(clean, `index${added}`)),
    ].find((candidate) => files.has(candidate));
  };
}

interface Package {
  folder: string;
  manifest: Json;
}

function readPackages(configs: Map<string, string>): Map<string, Package> {
  const packages = new Map<string, Package>();
  for (const [path, manifest] of readConfigs(configs, isPackageFile)) {
    const { name } = manifest;
    // On a repeated name the first path wins, so the result never depends on order.
    if (typeof name === 'string' && !packages.has(name))
      packages.set(name, { folder: posix.dirname(path), manifest });
  }
  return packages;
}

function resolvePackage(
  packages: Map<string, Package>,
  specifier: string,
  findFile: FindFile,
): string | null | undefined {
  const parts = specifier.split('/');
  const nameLength = specifier.startsWith('@') ? 2 : 1;
  const found = packages.get(parts.slice(0, nameLength).join('/'));
  if (!found) return undefined;

  const { folder, manifest } = found;
  const subPath = parts.slice(nameLength).join('/');
  const targets = exportTargets(manifest.exports, subPath ? `./${subPath}` : '.');
  if (subPath) targets.push(subPath, `src/${subPath}`);
  else {
    const { source, module, main, types } = manifest;
    // Entries often point to build output that is not listed, so end with the usual source file.
    targets.push(...[source, module, main, types].filter(isText), 'src/index', 'index');
  }
  return firstFound(targets, (target) => findFile(posix.join(folder, target))) ?? null;
}

/** Every file the "exports" field can give for one entry such as '.' or './button'. */
function exportTargets(exports: unknown, entry: string): string[] {
  const hasEntries = isObject(exports) && Object.keys(exports).some((key) => key.startsWith('.'));
  if (!hasEntries) return entry === '.' ? textsIn(exports) : [];
  if (entry in exports) return textsIn(exports[entry]);
  for (const [pattern, value] of byLongestPrefix(Object.entries(exports))) {
    const middle = matchStar(pattern, entry);
    if (middle !== undefined) return textsIn(value).map((text) => text.replaceAll('*', middle));
  }
  return [];
}

/** All texts inside nested conditions such as { import: { default: './a.js' } }. */
function textsIn(value: unknown): string[] {
  if (isText(value)) return [value];
  return isObject(value) ? Object.values(value).flatMap(textsIn) : [];
}

interface AliasScope {
  /** Folder the targets are relative to. */
  base: string;
  hasBaseUrl: boolean;
  paths: [pattern: string, targets: string[]][];
}

/** Aliases by the folder of the config file they come from. */
function readAliases(configs: Map<string, string>): Map<string, AliasScope[]> {
  const scopes = new Map<string, AliasScope[]>();
  for (const [path, config] of readConfigs(configs, isAliasFile)) {
    const options = isObject(config.compilerOptions) ? config.compilerOptions : {};
    const hasBaseUrl = isText(options.baseUrl);
    if (!hasBaseUrl && !isObject(options.paths)) continue;
    const folder = posix.dirname(path);
    const entries = Object.entries(isObject(options.paths) ? options.paths : {});
    const scope: AliasScope = {
      base: isText(options.baseUrl) ? posix.join(folder, options.baseUrl) : folder,
      hasBaseUrl,
      paths: byLongestPrefix(entries).map(([pattern, targets]) => [
        pattern,
        Array.isArray(targets) ? targets.filter(isText) : [],
      ]),
    };
    scopes.set(folder, [...(scopes.get(folder) ?? []), scope]);
  }
  return scopes;
}

/**
 * Looks in the file's folder, then in each folder above it.
 * "extends" is not followed: a shared base config nearly always sits in a folder above.
 */
function resolveAlias(
  aliases: Map<string, AliasScope[]>,
  fromPath: string,
  specifier: string,
  findFile: FindFile,
): string | null | undefined {
  let folder = fromPath;
  let matched = false;
  do {
    folder = posix.dirname(folder);
    for (const { base, hasBaseUrl, paths } of aliases.get(folder) ?? []) {
      for (const [pattern, targets] of paths) {
        const middle = matchStar(pattern, specifier);
        if (middle === undefined) continue;
        // A pattern for everything, or one that points at installed packages, says nothing.
        matched ||= pattern !== '*' && !targets.every((target) => target.includes('node_modules'));
        const found = firstFound(targets, (target) =>
          findFile(
            posix.join(
              base,
              target.replace('*', () => middle),
            ),
          ),
        );
        if (found) return found;
      }
      const found = hasBaseUrl ? findFile(posix.join(base, specifier)) : undefined;
      if (found) return found;
    }
  } while (folder !== '.');
  return matched ? null : undefined;
}

/** The text that '*' stands for, '' for an exact match, undefined for no match. */
function matchStar(pattern: string, text: string): string | undefined {
  const star = pattern.indexOf('*');
  if (star === -1) return pattern === text ? '' : undefined;
  const before = pattern.slice(0, star);
  const after = pattern.slice(star + 1);
  const fits =
    text.length >= before.length + after.length && text.startsWith(before) && text.endsWith(after);
  return fits ? text.slice(before.length, text.length - after.length) : undefined;
}

/** Most exact pattern first, the order TypeScript and Node use. */
function byLongestPrefix<T>(entries: [string, T][]): [string, T][] {
  const rank = (pattern: string) =>
    pattern.includes('*') ? pattern.indexOf('*') : Number.MAX_SAFE_INTEGER;
  return entries.toSorted(([a], [b]) => rank(b) - rank(a) || compareText(a, b));
}

/** Parsed config files in path order. Broken ones are left out. */
function readConfigs(configs: Map<string, string>, wanted: (path: string) => boolean) {
  const result: [path: string, json: Json][] = [];
  for (const path of [...configs.keys()].filter(wanted).sort(compareText)) {
    try {
      const text = stripJsonComments(configs.get(path)!, { trailingCommas: true });
      const json: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
      if (isObject(json)) result.push([path, json]);
    } catch {
      // A broken config only costs us its aliases.
    }
  }
  return result;
}

function firstFound(targets: string[], find: FindFile): string | undefined {
  for (const target of targets) {
    const found = find(target);
    if (found) return found;
  }
  return undefined;
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
