import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createDiskSource, languageOf } from './index.ts';

let root = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'p32-reader-'));
  const files: Record<string, string | Buffer> = {
    'src/b.ts': 'b',
    'src/a é.ts': 'a',
    'image.png': Buffer.from([1, 0, 2]),
    'big.json': 'x'.repeat(1024 * 1024 + 1),
    'pnpm-lock.yaml': '',
    'dist/out.js': '',
    '.p32/overlay.json': '{}',
    '.github/ci.yml': '',
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
});
afterEach(() => rm(root, { recursive: true, force: true }));

test('keeps the listed files that get a box, and leaves out big and deleted ones', async () => {
  const source = createDiskSource(root, async () => [
    'src/b.ts',
    'src/a é.ts',
    'src/b.ts',
    'image.png',
    'big.json',
    'pnpm-lock.yaml',
    'dist/out.js',
    '.p32/overlay.json',
    '.github/ci.yml',
    'deleted.ts',
  ]);
  expect(await source.list()).toEqual(['.github/ci.yml', 'src/a é.ts', 'src/b.ts']);
  expect(await source.read('src/b.ts')).toBe('b');
});

test('knows languages by extension', () => {
  expect(['a.ts', 'x/b.MJS', 'c.tsx', 'd.py', 'e.constructor', 'Makefile'].map(languageOf)).toEqual(
    ['ts', 'js', 'tsx', 'py', '', ''],
  );
});
