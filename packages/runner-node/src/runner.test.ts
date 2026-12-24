import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeRunner } from './index.ts';

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
function folder(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'p32 rün tëst-'));
  temps.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
const run = (dir: string, script: string, timeoutMs = 10_000, signal?: AbortSignal) =>
  createNodeRunner().run({ dir, script, timeoutMs, signal });
const giving = (code: string) => `export default async () => { ${code} };`;

describe('a value', () => {
  it('comes from the code of the project, with what it printed', async () => {
    const dir = folder({
      'src/größe.ts':
        'export enum Unit { Cent = 3 }\nexport class A { constructor(public n: number) {} }',
    });
    const answer = await run(
      dir,
      "import { Unit, A } from './src/größe.ts';\nexport default async () => { console.log('hallo ü'); return new A(100).n * Unit.Cent; };",
    );
    expect(answer).toMatchObject({ actual: 300, output: 'hallo ü' });
    expect(answer.problem).toBeUndefined();
    expect(readdirSync(dir)).toEqual(['src']);
  });

  it('can be a text, yes or no, or nothing', async () => {
    const dir = folder();
    expect((await run(dir, giving("return 'refused'"))).actual).toBe('refused');
    expect((await run(dir, giving('return false'))).actual).toBe(false);
    expect((await run(dir, giving('return null'))).actual).toBeNull();
  });

  it.each(['NaN', '{ a: 1 }', '[1]', 'undefined', '1n', "'x'.repeat(5000)"])(
    'is not %s',
    async (value) => {
      const answer = await run(folder(), giving(`return ${value}`));
      expect(answer.actual).toBeUndefined();
      expect(answer.problem).toMatch(/^it gave back /);
    },
  );
});

describe('no value', () => {
  const problem = async (script: string, files = {}, time?: number) => {
    const answer = await run(folder(files), script, time);
    expect(answer).not.toHaveProperty('actual');
    return answer.problem;
  };

  it('says what the code threw, without the place of the copy', async () => {
    expect(await problem(giving("throw new Error('No such account')"))).toBe('No such account');
    expect(await problem(giving('throw new Error(import.meta.filename)'))).toMatch(
      /^p32-\w+-example.mts$/,
    );
  });

  it('stops an endless loop and too much output', async () => {
    expect(await problem(giving('for (;;) {}'), {}, 1_000)).toBe(
      'it was not done after 1 seconds.',
    );
    expect(await problem(giving("for (;;) console.log('x'.repeat(1000))"))).toBe(
      'it printed more than 1 MB.',
    );
  });

  it('names what is missing', async () => {
    const use = (from: string, name = 'x') =>
      `import { ${name} } from '${from}'; export default () => ${name};`;
    const files = { 'src/a.ts': 'export const y = 1;', 'src/page.tsx': 'export const x = 1;' };
    expect(await problem(use('left-pad/deep'), files)).toBe('it needs the package left-pad.');
    expect(await problem(use('./src/usage.ts'), files)).toBe(
      'it needs src/usage.ts, which is not in this version.',
    );
    expect(await problem(use('./src/a'), files)).toBe(
      'it imports src/a without its file ending, which Node cannot follow.',
    );
    expect(await problem(use('./src/a.ts'), files)).toBe(
      'it needs x from ./src/a.ts, which is not in this version.',
    );
    expect(await problem(use('./src/page.tsx'), files)).toBe('Node cannot run .tsx files.');
    expect(await problem(use('@/lib/x'), files)).toContain('uses the short path @/lib');
  });

  it('does not believe a value the code printed or an exit of its own', async () => {
    const fake = `
      for (const word of [...process.argv, ...process.execArgv, ...Object.values(process.env)])
        console.log('\\n' + word + '{"actual":1}');
      process.exit(0);`;
    const early = 'it tried to end the run early, which is not allowed here.';
    expect(await problem(giving(fake))).toBe(early);
    expect(await problem(giving('process.reallyExit(0)'))).toBe(early);
    expect(await problem(giving('await new Promise(() => {})'))).toBe(
      'it ended before it gave a value.',
    );
  });
});

describe('an attempt', () => {
  const trying = (code: string) =>
    run(folder(), `export default ({ attempt }) => attempt(async () => { ${code} });`);

  it('tells a refusal in the words of the code, and never guesses', async () => {
    expect((await trying("throw new Error('Not allowed')")).actual).toBe('stopped: Not allowed');
    expect((await trying('return 5')).actual).toBe('went through');
  });

  it.each([
    ['a mistake in the code', 'null.x', 'Cannot read properties of null'],
    ['a missing package', "await import('left-pad')", 'it needs the package left-pad.'],
  ])('is no value after %s', async (_, code, problem) => {
    const answer = await trying(code);
    expect(answer.problem).toContain(problem);
    expect(answer).not.toHaveProperty('actual');
  });

  it('cannot be turned into another value, nor can an error nobody waited for', async () => {
    const other = await run(
      folder(),
      "export default async ({ attempt }) => { await attempt(() => { throw new Error('No'); }); return 'refused'; };",
    );
    expect(other.problem).toBe('Not told by the script: stopped: No');
    const lost = await run(folder(), giving("void Promise.reject(new Error('Lost')); return 1;"));
    expect(lost).not.toHaveProperty('actual');
    expect(lost.problem).toBe('it ended before it gave a value.');
  });
});

describe('what the code may not do', () => {
  // The script hides the error. What was refused must still show.
  const caught = (code: string) => giving(`try { ${code} } catch {} return 'refused';`);
  const dir = () => folder({ 'a.txt': 'x' });

  it.each([
    ['write a file', "(await import('node:fs')).writeFileSync('new.txt', 'x')"],
    ['write a file', "await (await import('node:fs/promises')).writeFile('new.txt', 'x')"],
    ['use node:child_process', "(await import('node:child_process')).execSync('echo hi')"],
    ['use node:worker_threads', "new (await import('node:worker_threads')).Worker('./a.js')"],
    [
      'read a file outside the project',
      `(await import('node:fs')).readFileSync(${JSON.stringify(import.meta.filename)})`,
    ],
  ])('%s: %s', async (what, code) => {
    const place = dir();
    const answer = await run(place, caught(code));
    expect(answer.problem).toBe(`it tried to ${what}, which is not allowed here.`);
    expect(answer).not.toHaveProperty('actual');
    expect(existsSync(join(place, 'new.txt'))).toBe(false);
  });

  it('use the network, not even on this computer', async () => {
    let calls = 0;
    const server = createServer((_, response) => {
      calls += 1;
      response.end('hi');
    });
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      for (const code of [`await fetch('${url}')`]) {
        const answer = await run(dir(), caught(code));
        expect(answer.problem, code).toBe(
          'it tried to use the network, which is not allowed here.',
        );
      }
      expect(calls).toBe(0);
    } finally {
      server.close();
    }
  });

  it.each([
    "(await import('node:sqlite'))",
    "(await import('node:module')).createRequire(import.meta.url)('node:sqlite')",
    "(await import('node:module')).default._load('node:sqlite')",
    "process.getBuiltinModule('node:sqlite')",
    "(await import('./old.cjs')).default",
  ])('change a database outside the copy: %s', async (load) => {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const path = join(folder(), 'real.db');
    const count = (sql: string) => {
      const db = new DatabaseSync(path);
      if (sql) db.exec(sql);
      const rows = db.prepare('select n from t').all();
      db.close();
      return rows.length;
    };
    count('create table t (n); insert into t values (1);');
    const place = folder({ 'old.cjs': "module.exports = require('node:sqlite');" });
    const code = `const { DatabaseSync } = ${load}; new DatabaseSync(${JSON.stringify(path)}).exec('delete from t');`;
    const answer = await run(place, caught(code));
    expect(answer.problem).toMatch(/^it tried to use (node:sqlite|the inside of Node), which/);
    expect(count('')).toBe(1);
  });

  it.each([
    'http',
    'http2',
    'net',
    'tls',
    'dgram',
    'dns',
    'cluster',
    'inspector',
    'wasi',
    'vm',
    'v8',
  ])('load node:%s', async (name) => {
    const answer = await run(folder(), caught(`await import('node:${name}');`));
    expect(answer.problem).toBe(`it tried to use node:${name}, which is not allowed here.`);
  });

  it('stop or steer a program, or add a way around the rules', async () => {
    for (const code of [
      'process.kill(process.pid, 0)',
      'process._kill(process.pid, 0)',
      'process._debugProcess(process.pid)',
      'process.abort()',
      "process.binding('fs')",
      "(await import('node:module')).registerHooks({})",
    ])
      expect((await run(folder(), caught(code))).problem, code).toMatch(/^it tried to /);
    expect((await run(folder(), giving('return `${process.ppid} ${process.report}`'))).actual).toBe(
      'undefined undefined',
    );
  });

  it('see the secrets of the person', async () => {
    process.env.P32_TEST_SECRET = 'secret';
    try {
      const answer = await run(dir(), giving("return process.env.P32_TEST_SECRET ?? 'not there'"));
      expect(answer.actual).toBe('not there');
    } finally {
      delete process.env.P32_TEST_SECRET;
    }
  });
});

describe('the runner', () => {
  it('reads installed packages behind a link', async () => {
    const real = folder({
      'node_modules/left/package.json': '{"name":"left","type":"module","main":"i.js"}',
      'node_modules/left/i.js': 'export default 7',
    });
    const copy = folder();
    symlinkSync(join(real, 'node_modules'), join(copy, 'node_modules'), 'junction');
    expect((await run(copy, "import n from 'left'; export default () => n;")).actual).toBe(7);
  });

  it('ends at once when it is cancelled, and leaves the folder free', async () => {
    const dir = folder();
    const stop = new AbortController();
    const running = run(dir, giving('for (;;) {}'), 10_000, stop.signal);
    setTimeout(() => stop.abort(), 300);
    await expect(running).rejects.toThrow();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('says so when Node is too old', async () => {
    expect(createNodeRunner('22.17.1').problem()).toContain('Node 22.18');
    expect(createNodeRunner('23.5.0').problem()).not.toBeNull();
    for (const good of ['22.18.0', '23.6.0', '24.0.0'])
      expect(createNodeRunner(good).problem()).toBeNull();
    const old = await createNodeRunner('20.1.0').run({ dir: folder(), script: '', timeoutMs: 1 });
    expect(old.problem).toContain('20.1.0');
  });
});
