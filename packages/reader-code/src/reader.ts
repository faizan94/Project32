import { posix } from 'node:path';
import { fileId, lineId, ROOT_ID } from '@p32/core';
import type { Box, FileSource, Gap, Line, MapDoc, Reader } from '@p32/core';
import pLimit from 'p-limit';
import { isBinaryName, isMapped, isMappedText } from './filter.ts';
import { groupFiles } from './group.ts';
import { isScript, languageOf, unreadLanguage } from './language.ts';
import { parseScript } from './parse.ts';
import { createResolver, isConfigFile } from './resolve.ts';
import type { Resolve } from './resolve.ts';
import { compareText } from './sort.ts';

/** Reads a JS or TS codebase into a map. Other files get a box without symbols. */
export function createCodeReader(): Reader {
  return { id: 'code', name: 'Code', read: readMap };
}

interface FileFacts {
  box: Box;
  imports: string[];
  /** What is already known to be missing, before imports are followed. */
  gaps: Gap[];
  /** Kept only for files the resolver needs. */
  configText?: string;
}

async function readMap(source: FileSource): Promise<MapDoc> {
  const listed = [...new Set(await source.list())].filter(isMapped).sort(compareText);
  const facts = await pLimit(32).map(listed, async (path) => {
    // One unreadable file must not stop the whole map. It becomes an empty box.
    try {
      const text = await source.read(path);
      return isMappedText(text) ? toFacts(path, text) : undefined;
    } catch (error) {
      const { code, message } = error as NodeJS.ErrnoException;
      const facts = toFacts(path, '');
      return { ...facts, gaps: [{ path, reason: 'unreadable' as const, detail: code ?? message }] };
    }
  });
  const files = facts.filter((file) => file !== undefined);

  const configs = new Map<string, string>();
  for (const { box, configText } of files)
    if (configText !== undefined) configs.set(box.path, configText);
  const resolve = createResolver(
    files.map(({ box }) => box.path),
    configs,
  );

  const followed = files.map((file) => follow(file, resolve));
  return {
    schema: 1,
    boxes: groupFiles(files.map(({ box }) => box)).sort(byId),
    lines: followed.flatMap(({ lines }) => lines).sort(byId),
    gaps: followed.flatMap(({ gaps }) => gaps).sort(byGap),
  };
}

function toFacts(path: string, text: string): FileFacts {
  const parsed = isScript(path) ? parseScript(path, text) : undefined;
  const language = unreadLanguage(path);
  const gaps: Gap[] = [
    ...(language ? [{ path, reason: 'language' as const, detail: language }] : []),
    ...(parsed?.error ? [{ path, reason: 'parse' as const, detail: parsed.error }] : []),
    ...(parsed?.dynamic ?? []).map((detail) => ({ path, reason: 'unresolved' as const, detail })),
  ];
  const box: Box = {
    id: fileId(path),
    floor: 'code',
    kind: 'file',
    // The real parent is set when files are grouped.
    parentId: ROOT_ID,
    title: posix.basename(path),
    summary: '',
    path,
    fileCount: 1,
    lineCount: countLines(text),
    language: languageOf(path),
    ...(parsed && { symbols: parsed.symbols }),
  };
  return {
    box,
    imports: parsed?.imports ?? [],
    gaps,
    ...(isConfigFile(path) && { configText: text }),
  };
}

/** The lines to the files that this one imports, and what could not be followed. */
function follow(
  { box, imports, gaps }: FileFacts,
  resolve: Resolve,
): { lines: Line[]; gaps: Gap[] } {
  const targets = new Set<string>();
  const lost: Gap[] = [];
  for (const specifier of imports) {
    const target = resolve(box.path, specifier);
    if (target) targets.add(target);
    // A picture or a font never has a box, so nothing is missing.
    else if (target === null && !isBinaryName(specifier.replace(/\?.*$/, '')))
      lost.push({ path: box.path, reason: 'unresolved', detail: specifier });
  }
  targets.delete(box.path);
  const lines = [...targets].map((target): Line => {
    const to = fileId(target);
    return { id: lineId(box.id, to), from: box.id, to, kind: 'import', weight: 1 };
  });
  return { lines, gaps: [...gaps, ...lost] };
}

/** A line break at the very end does not start a new line. */
function countLines(text: string): number {
  if (text === '') return 0;
  const breaks = text.split('\n').length;
  return text.endsWith('\n') ? breaks - 1 : breaks;
}

const byId = (a: { id: string }, b: { id: string }): number => compareText(a.id, b.id);
const byGap = (a: Gap, b: Gap): number =>
  compareText(a.path, b.path) ||
  compareText(a.reason, b.reason) ||
  compareText(a.detail ?? '', b.detail ?? '');
