import { posix } from 'node:path';
import { fileId, lineId, ROOT_ID } from '@p32/core';
import type { Box, FileSource, Line, MapDoc, Reader } from '@p32/core';
import pLimit from 'p-limit';
import { isMapped, isMappedText } from './filter.ts';
import { groupFiles } from './group.ts';
import { isScript, languageOf } from './language.ts';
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
  /** Kept only for files the resolver needs. */
  configText?: string;
}

async function readMap(source: FileSource): Promise<MapDoc> {
  const listed = [...new Set(await source.list())].filter(isMapped).sort(compareText);
  const facts = await pLimit(32).map(listed, async (path) => {
    // One unreadable file must not stop the whole map. It becomes an empty box.
    const text = await source.read(path).catch(() => '');
    return isMappedText(text) ? toFacts(path, text) : undefined;
  });
  const files = facts.filter((file) => file !== undefined);

  const configs = new Map<string, string>();
  for (const { box, configText } of files)
    if (configText !== undefined) configs.set(box.path, configText);
  const resolve = createResolver(
    files.map(({ box }) => box.path),
    configs,
  );

  return {
    schema: 1,
    boxes: groupFiles(files.map(({ box }) => box)).sort(byId),
    lines: files.flatMap((file) => importLines(file, resolve)).sort(byId),
  };
}

function toFacts(path: string, text: string): FileFacts {
  const parsed = isScript(path) ? parseScript(path, text) : undefined;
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
    ...(isConfigFile(path) && { configText: text }),
  };
}

function importLines({ box, imports }: FileFacts, resolve: Resolve): Line[] {
  const targets = new Set(imports.map((specifier) => resolve(box.path, specifier)));
  return [...targets]
    .filter((target): target is string => target !== undefined && target !== box.path)
    .map((target) => {
      const to = fileId(target);
      return { id: lineId(box.id, to), from: box.id, to, kind: 'import', weight: 1 };
    });
}

/** A line break at the very end does not start a new line. */
function countLines(text: string): number {
  if (text === '') return 0;
  const breaks = text.split('\n').length;
  return text.endsWith('\n') ? breaks - 1 : breaks;
}

const byId = (a: { id: string }, b: { id: string }): number => compareText(a.id, b.id);
