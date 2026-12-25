import { mkdtempSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  fileId,
  groupId,
  standingOf,
  type MapDiff,
  type MapDoc,
  type Overlay,
  type ReviewState,
} from '@p32/core';
import { batches, findPath } from './ai/files.ts';
import { findBox } from './routes/ai.ts';
import { withoutOwnFiles } from './project.ts';
import { whyNot } from './routes/reviews.ts';
import {
  commitAll,
  git,
  makeRepo,
  openApp,
  settle,
  tempFolder,
  writeIn,
  type Answer,
} from './test-folder.ts';

let root = '';
let app: Awaited<ReturnType<typeof openApp>>;

const call = <T>(...args: Parameters<typeof app.call>) => app.call<T>(...args);
const write = (path: string, text: string) => writeIn(root, path, text);
/** The map of a new review. */
const reviewed = async (base: string, head: string) =>
  call<MapDiff>('GET', `/reviews/${(await app.start(base, head)).data.review.id}/diff`);

beforeAll(async () => {
  root = tempFolder();
  makeRepo(root);
  write(
    'src/ui/page.ts',
    "import { load } from '../db/query.ts';\nexport const page = () => load();\n",
  );
  write('src/db/query.ts', 'export const load = () => 1;\n');
  write('src/old/gone.ts', 'export const gone = 1;\n');
  commitAll(root);
  git(root, 'checkout', '-q', '-b', 'feature');
  write(
    'src/ui/page.ts',
    "import { load } from '../db/query.ts';\nimport { pay } from '../pay/pay.ts';\nexport const page = () => load() + pay();\n",
  );
  write('src/pay/pay.ts', 'export const pay = () => 2;\n');
  rmSync(join(root, 'src/old/gone.ts'));
  commitAll(root);
  app = await openApp(root);
});

describe('safety', () => {
  it('refuses calls from other sites and paths outside the project', async () => {
    expect(
      (await call('GET', '/project', undefined, { origin: 'https://evil.example' })).status,
    ).toBe(403);
    expect((await call('GET', '/project', undefined, { host: 'evil.example' })).status).toBe(403);
    // Another page on this machine is another site too.
    for (const [site, status] of [
      ['same-site', 403],
      ['cross-site', 403],
      ['same-origin', 200],
      ['none', 200],
    ] as const) {
      const answer = await call('GET', '/project', undefined, { 'sec-fetch-site': site });
      expect(answer.status, site).toBe(status);
    }
    expect((await call('GET', '/file?path=../secret')).status).toBe(400);
    expect((await call('GET', '/file?path=C:/secret')).status).toBe(400);
  });
});

describe('dirty', () => {
  it('is about the code, not about what this tool saves', async () => {
    write('.p32/reviews/x.json', '{}');
    await settle();
    expect((await call<{ dirty: boolean }>('GET', '/project')).data.dirty).toBe(false);
    write('src/new.ts', 'x\n');
    await settle();
    expect((await call<{ dirty: boolean }>('GET', '/project')).data.dirty).toBe(true);
    rmSync(join(root, 'src/new.ts'));
    rmSync(join(root, '.p32'), { recursive: true });
    await settle();
  });
});

describe('/file', () => {
  it('gives nothing from .git, from the snapshots or from outside the project', async () => {
    write('.p32/history/config', 'SECRET');
    symlinkSync(tmpdir(), join(root, 'link'), 'junction');
    const outside = join(tmpdir(), 'p32-secret.txt');
    writeFileSync(outside, 'SECRET');
    const tricks = [
      '.git/config',
      '.GIT/config',
      'GIT~1/config',
      '.git./config',
      '.git::$INDEX_ALLOCATION/config',
      '.p32/history/config',
      '.P32/HISTORY/config',
      'link/p32-secret.txt',
      '../p32-secret.txt',
      '..\\p32-secret.txt',
      outside,
      '//localhost/C$/Windows/win.ini',
    ];
    for (const path of tricks) {
      const { status, data } = await call<{ text?: string }>(
        'GET',
        `/file?path=${encodeURIComponent(path)}`,
      );
      expect(status, path).toBeLessThan(500);
      expect(data.text ?? '', path).toBe('');
    }
    rmSync(outside);
    unlinkSync(join(root, 'link'));
    rmSync(join(root, '.p32'), { recursive: true });
  });

  it('writes nothing through a .p32 that is a link to somewhere else', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'p32 outside-'));
    symlinkSync(outside, join(root, '.p32'), 'junction');
    const { status } = await call('POST', '/reviews', {
      title: 'x',
      intent: '',
      base: 'main',
      head: 'feature',
    });
    expect(status).toBeGreaterThanOrEqual(400);
    expect(readdirSync(outside)).toEqual([]);
    unlinkSync(join(root, '.p32'));
    rmSync(outside, { recursive: true });
  });
});

describe('map and diff', () => {
  it('reads the map of the files on disk and of a commit', async () => {
    const disk = await call<MapDoc>('GET', '/map');
    const base = await app.project.mapAt('main');
    expect(disk.data.boxes.some((box) => box.id === fileId('src/pay/pay.ts'))).toBe(true);
    expect(base.boxes.some((box) => box.id === fileId('src/pay/pay.ts'))).toBe(false);
    expect(base.boxes.some((box) => box.id === fileId('src/old/gone.ts'))).toBe(true);
  });

  it('maps a branch to added, changed and removed boxes and lines', async () => {
    const { data } = await reviewed('main', 'feature');
    expect(data.files.map((f) => `${f.status} ${f.path}`)).toEqual([
      'removed src/old/gone.ts',
      'added src/pay/pay.ts',
      'modified src/ui/page.ts',
    ]);
    expect(data.boxes[fileId('src/pay/pay.ts')]?.status).toBe('added');
    expect(data.boxes[fileId('src/ui/page.ts')]?.status).toBe('changed');
    expect(data.boxes[fileId('src/old/gone.ts')]?.status).toBe('removed');
    expect(Object.values(data.lines)).toEqual(['added']);
  });

  it('gives a clear error for an unknown ref', async () => {
    const result = await app.start('nope', 'feature');
    expect(result.status).toBe(400);
    expect((result.data as Answer).error).toContain('nope');
  });
});

describe('overlay', () => {
  it('saves and returns what the person added', async () => {
    const { data } = await call<Overlay>('GET', '/overlay');
    data.titles[groupId('src/pay')] = 'Payments';
    expect((await call('PUT', '/overlay', data)).status).toBe(200);
    expect((await call<Overlay>('GET', '/overlay')).data.titles[groupId('src/pay')]).toBe(
      'Payments',
    );
    expect((await call('PUT', '/overlay', { nope: true })).status).toBe(400);
  });
});

describe('review', () => {
  it('goes from open to signed, and catches code that changed after a decision', async () => {
    const { start, state, okAll, close } = app;
    const made = await start('main', 'WORKTREE', 'Add payments');
    expect(made.status).toBe(200);
    const id = made.data.review.id;
    expect((await close(id)).data.error).toContain('Nobody has read this change yet');
    expect((await okAll(made.data)).data.standing.canSign).toBe(true);

    // The code changes after the person accepted it. That decision no longer counts.
    write('src/pay/pay.ts', 'export const pay = () => 3;\n');
    await settle();
    const stale = await state(id);
    expect(stale.data.standing).toMatchObject({ stale: ['rest'], canSign: false });

    await okAll(stale.data);
    const signed = await close(id);
    expect(signed.data.review.approval).toMatchObject({ verdict: 'approved', by: 'Tester' });
    expect(signed.data.movedOn).toBe(false);
    expect((await okAll(signed.data)).status).toBe(409);
    const record = await call<{ markdown: string }>('GET', `/reviews/${id}/record`);
    expect(record.data.markdown).toContain('Signed off by Tester');

    const reopened = await call<ReviewState>('DELETE', `/reviews/${id}/approval`);
    expect(reopened.data.review.approval).toBeUndefined();
    expect((await call('DELETE', `/reviews/${id}`)).status).toBe(200);
    expect((await call('GET', `/reviews/${id}`)).status).toBe(404);
    git(root, 'checkout', '-q', '--', 'src/pay/pay.ts');
  });

  it('follows the branch while open and freezes the record once approved', async () => {
    const { start, state, okAll, close } = app;
    // Another name for the same commit must not replace the name the review was started with.
    await app.start('main', git(root, 'rev-parse', 'feature'));
    const made = await start('main', 'feature');
    const id = made.data.review.id;
    expect(made.data.review.head.ref).toBe('feature');

    await okAll(made.data);
    write('src/pay/extra.ts', 'export const extra = 1;\n');
    commitAll(root, 'more work');
    await settle();
    const grown = await state(id);
    expect(grown.data.standing).toMatchObject({ stale: ['rest'], canSign: false });
    expect(grown.data.standing.notCovered).toContain('src/pay/extra.ts');

    await okAll(grown.data);
    expect((await close(id)).data.review.approval?.files).toHaveLength(4);

    write('src/pay/later.ts', 'export const later = 1;\n');
    commitAll(root, 'after approval');
    await settle();
    const later = await state(id);
    expect(later.data.movedOn).toBe(true);
    expect(later.data.standing).toMatchObject({ accepted: 1, open: [] });
    expect(later.data.standing.notCovered).toHaveLength(4);
    const frozen = await call<MapDiff>('GET', `/reviews/${id}/diff`);
    expect(frozen.data.files.map((f) => f.path)).not.toContain('src/pay/later.ts');
    const record = await call<{ markdown: string }>('GET', `/reviews/${id}/record`);
    expect(record.data.markdown).not.toContain('later.ts');
    await call('DELETE', `/reviews/${id}`);
  });
});

describe('withoutOwnFiles', () => {
  it('hides what the tool saves but never a real file that moved there', () => {
    const change = (path: string, status: 'modified' | 'renamed', oldPath?: string) => ({
      path,
      status,
      additions: 1,
      deletions: 1,
      binary: false,
      ...(oldPath ? { oldPath } : {}),
    });
    const out = withoutOwnFiles([
      change('.p32/overlay.json', 'modified'),
      change('.p32/reviews/b.md', 'renamed', 'src/b.md'),
      change('src/c.md', 'renamed', '.p32/artifacts/c.md'),
      change('.p32/evil.ts', 'modified'),
      change('.p32/reviews/evil.ts', 'modified'),
      change('src/a.ts', 'modified'),
    ]);
    expect(out.map((f) => `${f.status} ${f.path}`)).toEqual([
      'modified .p32/evil.ts',
      'modified .p32/reviews/evil.ts',
      'modified src/a.ts',
      'removed src/b.md',
      'added src/c.md',
    ]);
  });
});

describe('batches', () => {
  it('splits a big change and keeps every file', () => {
    const file = (path: string, additions: number) => ({
      path,
      status: 'modified' as const,
      additions,
      deletions: 0,
      binary: false,
    });
    const groups = batches([file('a', 900), file('b', 900), file('c', 5000), file('d', 1)], 1500);
    expect(groups.map((g) => g.map((f) => f.path))).toEqual([['a'], ['b'], ['c'], ['d']]);
  });
});

describe('findBox', () => {
  it('finds a box by id, path or title, and gives nothing for a guess', async () => {
    const { data: map } = await call<MapDoc>('GET', '/map');
    const id = fileId('src/db/query.ts');
    expect(findBox(map, id)).toBe(id);
    expect(findBox(map, 'src/db/query.ts')).toBe(id);
    expect(findBox(map, 'Query.ts')).toBe(id);
    expect(findBox(map, 'db/query.ts')).toBe(id);
    expect(findBox(map, 'billing')).toBe('');
    expect(findBox(map, undefined)).toBe('');
  });
});

describe('whyNot', () => {
  const file = (path: string) => ({
    path,
    status: 'modified' as const,
    additions: 1,
    deletions: 0,
    binary: false,
  });
  const standing = standingOf([], [], {}, {});
  const state = { files: [file('a.ts')], blocked: {}, points: [], standing };

  it('says what stands in the way', () => {
    const text = whyNot({
      ...state,
      standing: { ...standing, open: ['a', 'b', 'c'], stale: ['c'], sentBack: 1, engineer: 2 },
    });
    expect(text).toBe(
      'This cannot be signed off yet. 2 points to decide. 1 point changed after your decision. 1 point needs changes. 2 points need an engineer.',
    );
    expect(whyNot({ ...state, points: undefined })).toContain('Nobody has read this change yet.');
    expect(whyNot({ ...state, files: [] })).toBe(
      'Nothing changed, so there is nothing to sign off.',
    );
  });

  it('keeps a long list of files short', () => {
    const blocked = { a: '', b: '', c: '', d: '', e: '' };
    expect(whyNot({ ...state, blocked })).toContain('a, b, c and 2 more');
  });
});

describe('findPath', () => {
  const paths = ['src/auth/roles.ts', 'src/billing/usage.ts', 'src/a/index.ts', 'src/b/index.ts'];
  it('finds the file the AI meant, with or without a line number', () => {
    expect(findPath(paths, 'src/auth/roles.ts')).toBe('src/auth/roles.ts');
    expect(findPath(paths, 'src/auth/roles.ts:2')).toBe('src/auth/roles.ts');
    expect(findPath(paths, 'roles.ts:2-4')).toBe('src/auth/roles.ts');
    expect(findPath(paths, 'b/src/billing/usage.ts#L10')).toBe('src/billing/usage.ts');
    expect(findPath(paths, ' auth/roles.ts (12)')).toBe('src/auth/roles.ts');
  });
  it('gives nothing when the name fits two files or none', () => {
    expect(findPath(paths, 'index.ts')).toBeNull();
    expect(findPath(paths, 'other.ts')).toBeNull();
    expect(findPath(paths, 'oles.ts')).toBeNull();
  });
});
