import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fileId,
  groupId,
  standingOf,
  type MapDiff,
  type MapDoc,
  type Overlay,
  type ReviewState,
} from '@p32/core';
import { createApp } from './app.ts';
import { createProject, withoutOwnFiles } from './project.ts';
import { batches, findPath } from './ai/files.ts';
import { findBox } from './routes/ai.ts';
import { whyNot } from './routes/reviews.ts';

let root = '';
let app: ReturnType<typeof createApp>;

const run = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const commit = (message: string) => {
  run('add', '-A');
  run('commit', '-q', '-m', message);
};

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await app.request(`http://localhost/api${path}`, {
    method,
    headers: { host: 'localhost', 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: (await response.json()) as T };
}

// Reads reuse git lookups for a moment. Verdicts and approvals never do.
const settle = () => new Promise((done) => setTimeout(done, 800));

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'p32 server test-'));
  run('init', '-q', '-b', 'main');
  run('config', 'user.name', 'Tester');
  run('config', 'user.email', 'tester@example.test');
  run('config', 'commit.gpgsign', 'false');
  run('config', 'core.autocrlf', 'false');
  write(
    'src/ui/page.ts',
    "import { load } from '../db/query.ts';\nexport const page = () => load();\n",
  );
  write('src/db/query.ts', 'export const load = () => 1;\n');
  write('src/old/gone.ts', 'export const gone = 1;\n');
  commit('base');
  run('checkout', '-q', '-b', 'feature');
  write(
    'src/ui/page.ts',
    "import { load } from '../db/query.ts';\nimport { pay } from '../pay/pay.ts';\nexport const page = () => load() + pay();\n",
  );
  write('src/pay/pay.ts', 'export const pay = () => 2;\n');
  rmSync(join(root, 'src/old/gone.ts'));
  commit('feature');
  app = createApp(await createProject(root), join(root, 'no-ui'));
});

afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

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
    const base = await call<MapDoc>('GET', '/map?ref=main');
    expect(disk.data.boxes.some((box) => box.id === fileId('src/pay/pay.ts'))).toBe(true);
    expect(base.data.boxes.some((box) => box.id === fileId('src/pay/pay.ts'))).toBe(false);
    expect(base.data.boxes.some((box) => box.id === fileId('src/old/gone.ts'))).toBe(true);
  });

  it('maps a branch to added, changed and removed boxes and lines', async () => {
    const { data } = await call<MapDiff>('GET', '/diff?base=main&head=feature');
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
    const result = await call<{ error: string }>('GET', '/diff?base=nope&head=feature');
    expect(result.status).toBe(400);
    expect(result.data.error).toContain('nope');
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
  const paths = ['src/old/gone.ts', 'src/pay/pay.ts', 'src/ui/page.ts'];
  const start = (head: string) =>
    call<ReviewState>('POST', '/reviews', {
      title: 'Add pay',
      intent: 'Add payments',
      base: 'main',
      head,
    });

  it('goes from open to approved, and catches code that changed after a verdict', async () => {
    const made = await start('WORKTREE');
    expect(made.status).toBe(200);
    const id = made.data.review.id;
    expect(made.data.progress).toMatchObject({ total: 3, canApprove: false });

    const early = await call<{ error: string }>('POST', `/reviews/${id}/approval`, {
      verdict: 'approved',
      note: '',
    });
    expect(early.status).toBe(400);

    const seen = made.data.fingerprints;
    const settled = await call<ReviewState>('PUT', `/reviews/${id}/files`, {
      paths,
      verdict: 'ok',
      fingerprints: seen,
    });
    expect(settled.data.progress.canApprove).toBe(true);
    const outside = await call('PUT', `/reviews/${id}/files`, {
      paths: ['src/db/query.ts'],
      verdict: 'ok',
      fingerprints: seen,
    });
    expect(outside.status).toBe(400);

    // The code changes after the person said OK. That verdict no longer counts.
    write('src/pay/pay.ts', 'export const pay = () => 3;\n');
    await settle();
    const stale = await call<ReviewState>('GET', `/reviews/${id}`);
    expect(stale.data.progress.stale).toEqual(['src/pay/pay.ts']);
    expect(stale.data.progress.canApprove).toBe(false);

    // A verdict for what was on screen before the edit is refused.
    const late = await call('PUT', `/reviews/${id}/files`, {
      paths: ['src/pay/pay.ts'],
      verdict: 'ok',
      fingerprints: seen,
    });
    expect(late.status).toBe(409);

    await call('PUT', `/reviews/${id}/files`, {
      paths: ['src/pay/pay.ts'],
      verdict: 'ok',
      comment: 'checked again',
      fingerprints: stale.data.fingerprints,
    });
    await call('POST', `/reviews/${id}/events`, { target: fileId('src/pay/pay.ts') });
    const approved = await call<ReviewState>('POST', `/reviews/${id}/approval`, {
      verdict: 'approved',
      note: 'ship it',
    });
    expect(approved.data.review.approval).toMatchObject({
      verdict: 'approved',
      by: 'Tester',
      note: 'ship it',
    });
    expect(approved.data.movedOn).toBe(false);

    expect(
      (await call('PUT', `/reviews/${id}/files`, { paths, verdict: 'concern', fingerprints: seen }))
        .status,
    ).toBe(409);
    const record = await call<{ markdown: string }>('GET', `/reviews/${id}/record`);
    expect(record.data.markdown).toContain('Signed by Tester');
    expect(record.data.markdown).toContain('checked again');
    expect(record.data.markdown).toContain('opened file:src/pay/pay.ts');

    const reopened = await call<ReviewState>('DELETE', `/reviews/${id}/approval`);
    expect(reopened.data.review.approval).toBeUndefined();
    expect((await call('DELETE', `/reviews/${id}`)).status).toBe(200);
    expect((await call('GET', `/reviews/${id}`)).status).toBe(404);
    run('checkout', '-q', '--', 'src/pay/pay.ts');
  });

  it('keeps every verdict when many arrive at once', async () => {
    const made = await start('feature');
    const id = made.data.review.id;
    await Promise.all(
      paths.map((path) =>
        call('PUT', `/reviews/${id}/files`, {
          paths: [path],
          verdict: 'ok',
          fingerprints: made.data.fingerprints,
        }),
      ),
    );
    const after = await call<ReviewState>('GET', `/reviews/${id}`);
    expect(Object.keys(after.data.review.files).sort()).toEqual(paths);
    await call('DELETE', `/reviews/${id}`);
  });

  it('follows the branch while open and freezes the record once approved', async () => {
    // Another name for the same commit must not replace the name the review was started with.
    await call('GET', `/diff?base=main&head=${run('rev-parse', 'feature')}`);
    const made = await start('feature');
    const id = made.data.review.id;
    expect(made.data.review.head.ref).toBe('feature');

    await call('PUT', `/reviews/${id}/files`, {
      paths,
      verdict: 'ok',
      fingerprints: made.data.fingerprints,
    });
    write('src/pay/extra.ts', 'export const extra = 1;\n');
    commit('more work');
    await settle();
    const grown = await call<ReviewState>('GET', `/reviews/${id}`);
    expect(grown.data.progress).toMatchObject({
      total: 4,
      open: ['src/pay/extra.ts'],
      canApprove: false,
    });

    await call('PUT', `/reviews/${id}/files`, {
      paths: ['src/pay/extra.ts'],
      verdict: 'ok',
      fingerprints: grown.data.fingerprints,
    });
    const approved = await call<ReviewState>('POST', `/reviews/${id}/approval`, {
      verdict: 'approved',
      note: '',
    });
    expect(approved.data.review.approval?.files).toHaveLength(4);

    write('src/pay/later.ts', 'export const later = 1;\n');
    commit('after approval');
    await settle();
    const later = await call<ReviewState>('GET', `/reviews/${id}`);
    expect(later.data.movedOn).toBe(true);
    expect(later.data.progress).toMatchObject({ total: 4, ok: 4, open: [] });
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
  const base = { total: 3, ok: 0, concern: 0, stale: [], open: [], canApprove: false };
  const standing = standingOf([], [], {}, {});
  it('names the files that stand in the way', () => {
    const text = whyNot({
      progress: { ...base, ok: 1, concern: 1, stale: ['a.ts'], open: ['a.ts', 'b.ts'] },
      blocked: {},
      standing,
    });
    expect(text).toContain('The code changed after your verdict: a.ts.');
    expect(text).toContain('Not looked at yet: b.ts.');
    expect(text).toContain('1 file has a concern.');
  });
  it('keeps a long list short', () => {
    const open = ['a', 'b', 'c', 'd', 'e'];
    expect(whyNot({ progress: { ...base, total: 5, open }, blocked: {}, standing })).toContain(
      'a, b, c and 2 more',
    );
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
