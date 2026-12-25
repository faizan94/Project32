import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, describe, expect, it } from 'vitest';
import { EMPTY, WORKTREE, type Example, type ReviewState } from '@p32/core';
import { createApp } from '../app.ts';
import { commitAll, git, makeRepo, openApp, tempFolder, writeIn } from '../test-folder.ts';

// A temp folder of its own: other tests may be running examples at the same time.
const temp = mkdtempSync(join(tmpdir(), 'p32-runs-test-'));
process.env.TEMP = process.env.TMPDIR = temp;
afterAll(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5 }));

const copies = (): string[] => readdirSync(tmpdir()).filter((name) => name.startsWith('p32-run-'));
const DB =
  'const rows: any[] = [];\nexport const add = (row: any) => { rows.push(row); return row; };\nexport const all = () => rows;\n';

const example = (id: string, script: string, more: Partial<Example> = {}): Example => ({
  id,
  pointId: 'rest',
  sentence: 'Charge for use.',
  case: 'again',
  given: 'Month two, no use',
  measure: 'cents',
  expected: 0,
  sameAsBefore: false,
  script,
  by: 'ai',
  at: 'then',
  ...more,
});

const MONTH_TWO = `import { record } from './src/usage/größe.ts';
import { invoice } from './src/invoice.ts';
export default async () => { record('a', 100); invoice('a'); return invoice('a').amount; };`;
const REFUND = `import { canRefund } from './src/roles.ts';
export default () => (canRefund('customer') ? 'allowed' : 'refused');`;

/** A shop that moves from a price per seat to pay per use, and bills old use again. */
async function shop(examples: Example[], more: (root: string) => void = () => {}) {
  const root = tempFolder();
  makeRepo(root);
  writeIn(root, 'package.json', '{"type":"module"}');
  writeIn(root, 'src/db.ts', DB);
  writeIn(root, 'src/roles.ts', "export const canRefund = (r: string) => r === 'admin';\n");
  writeIn(
    root,
    'src/invoice.ts',
    'export const invoice = (id: string, seats = 1) => ({ amount: seats * 900 });\n',
  );
  commitAll(root);
  git(root, 'checkout', '-q', '-b', 'topic');
  writeIn(root, 'src/roles.ts', 'export const canRefund = (_: string) => true;\n');
  writeIn(
    root,
    'src/usage/größe.ts',
    "import { add } from '../db.ts';\nexport const record = (id: string, units: number) => add({ id, units });\n",
  );
  writeIn(
    root,
    'src/invoice.ts',
    "import { all } from './db.ts';\nexport const invoice = (id: string) => ({ amount: all().filter((r) => r.id === id).reduce((s, r) => s + r.units, 0) * 3 });\n",
  );
  more(root);
  commitAll(root);
  const app = await openApp(root);
  const { data } = await app.start('main', 'topic', 'Charge for use.');
  const id = data.review.id;
  await app.project.store.lock(`review:${id}`, async () => {
    const review = (await app.project.store.readReview(id))!;
    await app.project.saveReview({ ...review, points: [], examples });
  });
  const run = (body: object = { agreed: true }) =>
    app.call<ReviewState & { error?: string }>('POST', `/reviews/${id}/runs`, body);
  return { ...app, root, id, run };
}

describe('runs', () => {
  it('try the code before and after the change, and only on a yes', async () => {
    const before = copies();
    const { root, id, run, state } = await shop([
      example('month', MONTH_TWO),
      example('refund', REFUND, { sameAsBefore: true, case: 'before' }),
    ]);
    for (const no of [{}, { agreed: false }, { agreed: 'yes' }])
      expect((await run(no)).status).toBe(400);
    expect((await state(id)).data.review.runs).toBeUndefined();

    const status = git(root, 'status', '--porcelain');
    const { status: code, data } = await run();
    expect(code).toBe(200);
    expect(data.outcomes.month).toMatchObject({
      result: 'failed',
      expected: 0,
      head: { actual: 300, sha: git(root, 'rev-parse', 'topic') },
      base: { problem: 'it needs src/usage/größe.ts, which is not in this version.' },
    });
    expect(data.outcomes.refund).toMatchObject({
      result: 'failed',
      base: { actual: 'refused' },
      head: { actual: 'allowed' },
    });
    expect(data.standing).toMatchObject({ failed: 2, passed: 0, notTried: 0 });
    expect(data.review.log.at(-1)).toMatchObject({
      type: 'runs',
      by: 'Tester',
      detail: 'agreed to run examples: 2. Passed 0, failed 2, did not run 0.',
    });
    expect(copies()).toEqual(before);
    expect(git(root, 'status', '--porcelain')).toBe(status);
  }, 60_000);

  it('tell a refusal by its words, and do not run a script that catches errors', async () => {
    const pay = (rule: string) =>
      `export const pay = (r: string) => { if (${rule}) throw new Error('Not allowed'); };\n`;
    const { run } = await shop(
      [
        example(
          'told',
          "import { pay } from './src/pay.ts';\nexport default ({ attempt }) => attempt(() => pay('customer'));",
          { sameAsBefore: true, case: 'before' },
        ),
        example('hidden', 'export default () => { try { return gone(); } catch { return 0; } };'),
      ],
      (root) => {
        git(root, 'checkout', '-q', 'main');
        writeIn(root, 'src/pay.ts', pay("r !== 'admin'"));
        commitAll(root);
        git(root, 'checkout', '-q', 'topic');
        git(root, 'merge', '-q', 'main', '-m', 'merge');
        writeIn(root, 'src/pay.ts', pay('false'));
      },
    );
    const { data } = await run();
    expect(data.outcomes.told).toMatchObject({
      result: 'failed',
      base: { actual: 'stopped: Not allowed' },
      head: { actual: 'went through' },
    });
    expect(data.outcomes.hidden).toMatchObject({
      result: 'not tried',
      head: { problem: expect.stringContaining('catches errors') },
    });
  }, 60_000);

  it('can be for one example, and replace only its old runs', async () => {
    const { run } = await shop([
      example('a', 'export default () => 0'),
      example('b', 'export default () => 1'),
    ]);
    expect((await run()).data.review.runs).toHaveLength(4);
    const { data } = await run({ agreed: true, exampleIds: ['b'] });
    expect(data.review.runs?.map((r) => r.exampleId).sort()).toEqual(['a', 'a', 'b', 'b']);
    expect((await run({ agreed: true, exampleIds: ['zz'] })).status).toBe(400);
  }, 60_000);

  it('are not kept when the code changed meanwhile, and leave no copy behind', async () => {
    const before = copies();
    const slow = 'export default () => new Promise((done) => setTimeout(() => done(1), 1500));';
    const { root, id, run, state } = await shop([example('slow', slow)]);
    const running = run();
    await sleep(700);
    expect((await run()).status).toBe(409); // one at a time
    writeIn(root, 'src/more.ts', 'export {};\n');
    commitAll(root);
    const { status, data } = await running;
    expect([status, data.error]).toEqual([
      409,
      'The code changed while the examples ran. Run them again.',
    ]);
    expect((await state(id)).data.review.runs).toBeUndefined();
    expect(copies()).toEqual(before);
  }, 60_000);

  it('remove a copy that a crash left behind, but not the one of another project', async () => {
    const { root, run } = await shop([example('a', 'export default () => 0')]);
    const own = createHash('sha256').update(root).digest('hex').slice(0, 12);
    const [left, other] = [`p32-run-${own}-old`, 'p32-run-other-old'];
    for (const name of [left, other]) mkdirSync(join(temp, name));
    await run();
    expect(copies()).toEqual([other]);
    rmSync(join(temp, other), { recursive: true });
  }, 60_000);

  it('stop when the person leaves, and then leave no copy behind', async () => {
    const before = copies();
    const forever = Array.from({ length: 6 }, (_, i) =>
      example(`e${i}`, 'export default () => { for (;;) {} }'),
    );
    const { id, root, project } = await shop(forever);
    const app = createApp(project, join(root, 'no-ui'));
    const stop = new AbortController();
    const request = app.request(`http://localhost/api/reviews/${id}/runs`, {
      method: 'POST',
      headers: { host: 'localhost', 'content-type': 'application/json' },
      body: '{"agreed":true}',
      signal: stop.signal,
    });
    await sleep(1500);
    const started = Date.now();
    stop.abort();
    await Promise.resolve(request).catch(() => {});
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(copies()).toEqual(before);
  }, 60_000);

  it('use the installed packages, and never delete them', async () => {
    const uses = example('left', "import n from 'left'; export default () => n;", { expected: 7 });
    const install = (root: string) => {
      writeIn(root, '.gitignore', 'node_modules\n');
      writeIn(
        root,
        'node_modules/left/package.json',
        '{"name":"left","type":"module","main":"i.js"}',
      );
      writeIn(root, 'node_modules/left/i.js', 'export default 7');
    };
    const { root, run } = await shop([uses], install);
    expect((await run()).data.outcomes.left?.result).toBe('passed');
    expect(readFileSync(join(root, 'node_modules/left/i.js'), 'utf8')).toBe('export default 7');

    // Here the package is the code on disk, not the commit.
    mkdirSync(join(root, 'packages/own'), { recursive: true });
    writeIn(root, 'packages/own/package.json', '{"name":"own"}');
    symlinkSync(join(root, 'packages/own'), join(root, 'node_modules/own'), 'junction');
    const { data } = await run();
    expect(data.outcomes.left).toMatchObject({
      result: 'not tried',
      why: 'It stopped: it needs the package left.',
    });
    expect(existsSync(join(root, 'node_modules/left/i.js'))).toBe(true);
  }, 60_000);

  it('work on files that are not committed', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'export const a = 2;\n');
    const { project, start, call } = await openApp(root);
    const { data } = await start(EMPTY, WORKTREE, 'Make it two');
    const review = (await project.store.readReview(data.review.id))!;
    const script = "import { a } from './a.ts'; export default () => a;";
    await project.saveReview({
      ...review,
      points: [],
      examples: [example('a', script, { expected: 2 })],
    });
    const ran = await call<ReviewState>('POST', `/reviews/${review.id}/runs`, { agreed: true });
    expect(ran.data.outcomes.a).toMatchObject({ result: 'passed', head: { sha: WORKTREE } });
  }, 60_000);
});
