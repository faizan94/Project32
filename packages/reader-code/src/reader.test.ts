import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileId, groupId, lineId, MapDocSchema, ROOT_ID } from '@p32/core';
import type { MapDoc } from '@p32/core';
import { expect, test } from 'vitest';
import { isMapped } from './filter.ts';
import { createCodeReader, createDiskSource } from './index.ts';
import { memorySource } from './memory-source.ts';

const readFiles = (files: Record<string, string>) => createCodeReader().read(memorySource(files));
const code = (lines: number) => 'x;\n'.repeat(lines);
/** Five small folders, so a test level has enough boxes and nothing gets opened. */
const fiveFolders = Object.fromEntries(['v', 'w', 'x', 'y', 'z'].map((name) => [`${name}/1`, '']));
const childrenOf = (map: MapDoc, parentId: string) =>
  map.boxes.filter((box) => box.parentId === parentId);
const box = (map: MapDoc, id: string) => map.boxes.find((item) => item.id === id);

/** Every box except the root has a listed group as parent, and sizes add up. */
function expectSoundTree(map: MapDoc) {
  MapDocSchema.parse(map);
  const ids = map.boxes.map(({ id }) => id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toEqual(ids.toSorted((a, b) => (a < b ? -1 : 1)));
  for (const group of map.boxes.filter(({ kind }) => kind === 'group')) {
    const children = childrenOf(map, group.id);
    expect(children.length).toBeLessThanOrEqual(12);
    expect(group.lineCount).toBe(children.reduce((sum, child) => sum + child.lineCount, 0));
    expect(group.fileCount).toBe(children.reduce((sum, child) => sum + child.fileCount, 0));
  }
  for (const { id, parentId } of map.boxes)
    if (id === ROOT_ID) expect(parentId).toBeNull();
    else expect(box(map, parentId!)?.kind).toBe('group');
}

test('makes a box for every file and one line per file pair', async () => {
  const map = await readFiles({
    'a.ts': "import { b } from './b';\nexport * from './b.ts';\nimport 'react';\nimport './a';\n",
    'b.ts': 'export const b = 1;',
    'notes.md': '# Hi\n\n',
    'empty.css': '',
  });
  expectSoundTree(map);
  expect(map.lines).toEqual([
    {
      id: lineId(fileId('a.ts'), fileId('b.ts')),
      from: fileId('a.ts'),
      to: fileId('b.ts'),
      kind: 'import',
      weight: 1,
    },
  ]);
  expect(box(map, fileId('a.ts'))).toMatchObject({ floor: 'code', language: 'ts', lineCount: 4 });
  expect(box(map, fileId('b.ts'))?.symbols).toHaveLength(1);
  expect(box(map, fileId('notes.md'))).toMatchObject({ language: 'md', lineCount: 2 });
  expect(box(map, fileId('notes.md'))).not.toHaveProperty('symbols');
  expect(box(map, fileId('empty.css'))?.lineCount).toBe(0);
});

test('merges a folder that only holds one folder into its child', async () => {
  const map = await readFiles({
    'packages/core/a.ts': code(1),
    'packages/core/b.ts': code(1),
    ...fiveFolders,
  });
  expectSoundTree(map);
  expect(box(map, groupId('packages'))).toBeUndefined();
  expect(box(map, groupId('packages/core'))).toMatchObject({
    title: 'packages/core',
    parentId: ROOT_ID,
    fileCount: 2,
  });
});

test('opens the largest group until a small level has six boxes', async () => {
  const map = await readFiles({
    'big/a/1.ts': code(50),
    'big/b/1.ts': code(5),
    'big/c/1.ts': code(5),
    'small/x/1.ts': code(9),
    'small/y/1.ts': code(9),
    'small/z/1.ts': code(9),
    'readme.md': code(1),
  });
  expectSoundTree(map);
  // big opens (5 boxes), then big/a (still 5), then small (7).
  expect(childrenOf(map, ROOT_ID).map(({ path }) => path)).toEqual([
    'big/a/1.ts',
    'readme.md',
    'big/b',
    'big/c',
    'small/x',
    'small/y',
    'small/z',
  ]);
});

test('leaves a level with six boxes alone', async () => {
  const map = await readFiles({ 'a/1': '', 'a/2': '', ...fiveFolders });
  const titles = childrenOf(map, ROOT_ID).map(({ title }) => title);
  expect(titles).toEqual(['a', 'v', 'w', 'x', 'y', 'z']);
});

test('shows the path when two boxes on a level have the same name', async () => {
  const map = await readFiles({
    'apps/web/1.ts': code(1),
    'apps/api/1.ts': code(1),
    'apps/cli/1.ts': code(1),
    'packages/web/1.ts': code(1),
    'packages/ui/1.ts': code(1),
    'packages/db/1.ts': code(1),
  });
  expectSoundTree(map);
  expect(childrenOf(map, ROOT_ID).map(({ title }) => title)).toEqual([
    'api',
    'cli',
    'apps/web',
    'db',
    'ui',
    'packages/web',
  ]);
});

test('puts the smallest boxes of a crowded level under Other', async () => {
  const files: Record<string, string> = { ...fiveFolders };
  for (let size = 1; size <= 14; size++) files[`src/lib/f${size}.ts`] = code(size);
  const map = await readFiles(files);
  expectSoundTree(map);
  const other = groupId('src/lib/~other');
  expect(childrenOf(map, groupId('src/lib'))).toHaveLength(12);
  expect(box(map, other)).toMatchObject({ title: 'Other', fileCount: 3, lineCount: 6 });
  expect(childrenOf(map, other).map(({ title }) => title)).toEqual(['f1.ts', 'f2.ts', 'f3.ts']);
});

test('puts many loose files next to folders under Files', async () => {
  const files: Record<string, string> = {};
  for (const name of ['a', 'b', 'c', 'd']) {
    files[`${name}.json`] = '';
    files[`lib/${name}.ts`] = code(2);
    files[`lib/${name}/1.ts`] = code(1);
  }
  const map = await readFiles(files);
  expectSoundTree(map);
  // lib is opened and brings its own Files group. Files groups themselves stay closed.
  const top = childrenOf(map, ROOT_ID);
  expect(top.map(({ id }) => id)).toContain(groupId('~files'));
  expect(top.map(({ id }) => id)).toContain(groupId('lib/~files'));
  expect(top.map(({ title }) => title)).toEqual(expect.arrayContaining(['Files', 'lib/Files']));
  expect(childrenOf(map, groupId('~files'))).toHaveLength(4);
});

test('leaves three loose files next to a folder', async () => {
  const map = await readFiles({ '1.md': '', '2.md': '', '3.md': '', 'a/1': '', 'a/2': '' });
  expect(box(map, groupId('~files'))).toBeUndefined();
});

test('uses a short id for Other at the root', async () => {
  const files = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`d${i}/1.ts`, '']));
  const map = await readFiles(files);
  expectSoundTree(map);
  expect(childrenOf(map, groupId('~other'))).toHaveLength(2);
});

test('skips the same files for every source', async () => {
  const kept = { 'a.ts': "import './logo.png';\nimport './b';", 'b.ts': '' };
  const skipped = {
    'pnpm-lock.yaml': 'a: 1',
    'logo.png': 'png',
    '.p32/x.json': '{}',
    'node_modules/x/index.js': '',
    'huge.json': 'x'.repeat(1024 * 1024 + 1),
    'data.unknown': 'a\0b',
  };
  expect(await readFiles({ ...skipped, ...kept })).toEqual(await readFiles(kept));
  expect(Object.keys(skipped).filter(isMapped)).toEqual(['huge.json', 'data.unknown']);
  expect(['src/build/a.ts', 'distance.ts', 'logo.svg'].every(isMapped)).toBe(true);
});

test('gives the same map when files are listed in another order', async () => {
  const files: Record<string, string> = { 'package.json': '{"name":"x"}' };
  for (let i = 0; i < 60; i++)
    files[`src/${i % 7}/${i % 3}/f${i}.ts`] =
      `import '../../${(i + 1) % 7}/${(i + 1) % 3}/f${i + 1}';`;
  const shuffled = Object.fromEntries(
    Object.entries(files)
      .map((entry, index) => ({ entry, key: (index * 37) % 61 }))
      .sort((a, b) => a.key - b.key)
      .map(({ entry }) => entry),
  );
  expect(Object.keys(shuffled)).not.toEqual(Object.keys(files));
  const map = await readFiles(files);
  expectSoundTree(map);
  expect(map.lines.length).toBeGreaterThan(50);
  expect(await readFiles(shuffled)).toEqual(map);
});

test('survives broken, unreadable and missing files', async () => {
  const source = memorySource({ 'bad.ts': 'function ( {{{', 'gone.ts': '', 'package.json': '{' });
  const map = await createCodeReader().read({
    list: source.list,
    read: (path) => (path === 'gone.ts' ? Promise.reject(new Error('gone')) : source.read(path)),
  });
  expectSoundTree(map);
  expect(box(map, fileId('bad.ts'))).toMatchObject({ symbols: [], lineCount: 1 });
  expect(box(map, fileId('gone.ts'))?.lineCount).toBe(0);
  expectSoundTree(await readFiles({}));
});

test('reads this repo', async () => {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const listFiles = async () =>
    execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
      .split('\0')
      .filter(Boolean);
  const map = await createCodeReader().read(createDiskSource(root, listFiles));
  expectSoundTree(map);
  const reader = fileId('packages/reader-code/src/reader.ts');
  expect(map.lines.map(({ id }) => id)).toContain(
    lineId(reader, fileId('packages/core/src/index.ts')),
  );
  for (const { title, fileCount, lineCount } of childrenOf(map, ROOT_ID))
    console.log(`${title}: ${fileCount} files, ${lineCount} lines`);
});

test('names what it could not read or follow, and nothing else', async () => {
  const files = {
    'z.ts': `import './gone'; import { x } from '@/nope'; import '#inner'; import 'react';
      import 'node:fs'; import './logo.png?url'; import './a'; import 'virtual:pages';
      const page = import(\`./pages/\${name}.ts\`); const plain = import(\`./a\`); require(name);`,
    'a.ts': 'export const a = 1;',
    'broken ü.ts': "import './a';\nexport const y = ;",
    'main.go': 'package main',
    'App.vue': '<template />',
    'notes.md': '',
    'style.css': '',
    'data.json': '{}',
    'locked.ts': '',
    'tsconfig.json': '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}',
  };
  const source = memorySource(files);
  const read = (path: string) =>
    path === 'locked.ts'
      ? Promise.reject(Object.assign(new Error('open C:\\x'), { code: 'EBUSY' }))
      : source.read(path);
  const map = await createCodeReader().read({ ...source, read });
  MapDocSchema.parse(map);
  expect(map.gaps).toEqual([
    { path: 'App.vue', reason: 'language', detail: 'Vue' },
    { path: 'broken ü.ts', reason: 'parse', detail: expect.any(String) },
    { path: 'locked.ts', reason: 'unreadable', detail: 'EBUSY' },
    { path: 'main.go', reason: 'language', detail: 'Go' },
    { path: 'z.ts', reason: 'unresolved', detail: '#inner' },
    { path: 'z.ts', reason: 'unresolved', detail: './gone' },
    { path: 'z.ts', reason: 'unresolved', detail: '@/nope' },
    { path: 'z.ts', reason: 'unresolved', detail: 'import(`./pages/${name}.ts`)' },
    { path: 'z.ts', reason: 'unresolved', detail: 'require(name)' },
  ]);
  expect(map.lines.map(({ from, to }) => [from, to])).toEqual([[fileId('z.ts'), fileId('a.ts')]]);
  const again = await createCodeReader().read({
    list: async () => Object.keys(files).reverse(),
    read,
  });
  expect(again).toEqual(map);
});
