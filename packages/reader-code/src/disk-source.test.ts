import { execFileSync } from 'node:child_process';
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
    'node_modules/x/index.js': '',
    'dist/out.js': '',
    '.p32/overlay.json': '{}',
    '.github/ci.yml': '',
    '.gitignore': 'node_modules\nsecret.txt\n',
    'secret.txt': '',
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
});
afterEach(() => rm(root, { recursive: true, force: true }));

test('walks a plain folder', async () => {
  const source = createDiskSource(root);
  expect(await source.list()).toEqual(['.gitignore', 'secret.txt', 'src/a é.ts', 'src/b.ts']);
  expect(await source.read('src/b.ts')).toBe('b');
});

test('follows .gitignore in a git repo and leaves out deleted files', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init');
  git('add', 'src');
  await rm(join(root, 'src/b.ts'));
  expect(await createDiskSource(root).list()).toEqual([
    '.github/ci.yml',
    '.gitignore',
    'src/a é.ts',
  ]);
});

test('knows languages by extension', () => {
  expect(['a.ts', 'x/b.MJS', 'c.tsx', 'd.py', 'e.constructor', 'Makefile'].map(languageOf)).toEqual(
    ['ts', 'js', 'tsx', 'py', '', ''],
  );
});
