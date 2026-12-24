import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, parse } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROJECT_HEADER, type ProjectInfo, type ProjectList, type RefList } from '@p32/core';
import { createHost } from './host.ts';
import { dialogCommand, pickFolder } from './pickFolder.ts';
import { createRecent } from './recent.ts';

let dir: string;
const local = { host: 'localhost:4399' };

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'p32-projects-'));
  for (const name of ['one', 'two']) {
    await mkdir(join(dir, name));
    await writeFile(join(dir, name, `${name}.ts`), 'export const a = 1;\n');
  }
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('recent folders', () => {
  it('keeps the newest first, each folder once, and survives a broken file', async () => {
    const file = join(dir, 'home', 'recent.json');
    const recent = createRecent(file);
    expect(await recent.list()).toEqual([]);
    await recent.add(join(dir, 'one'));
    await recent.add(join(dir, 'two'));
    await recent.add(join(dir, 'one'));
    expect((await recent.list()).map((item) => item.name)).toEqual(['one', 'two']);
    await writeFile(file, 'not json');
    expect(await recent.list()).toEqual([]);
  });
});

describe('the folder dialog', () => {
  it('exists on the three desktop systems', () => {
    expect(dialogCommand('win32')?.[0]).toBe('powershell.exe');
    expect(dialogCommand('darwin')?.[0]).toBe('osascript');
    expect(dialogCommand('linux')?.[0]).toBe('zenity');
    expect(dialogCommand('aix')).toBeNull();
  });

  it('gives any path as it is, one dialog at a time, and null when closed', async () => {
    const path = join(dir, 'Größe 日本');
    const print = (text: string): [string, string[]] => [
      process.execPath,
      ['-e', `setTimeout(() => process.stdout.write(${JSON.stringify(text)}), 200)`],
    ];
    const first = pickFolder(print(`${path}\n`));
    await expect(pickFolder(print('x'))).rejects.toThrow('already open');
    expect(await first).toBe(path);
    expect(await pickFolder(print(''))).toBeNull();
    await expect(pickFolder(['no-such-program', []])).rejects.toThrow('Type the path');
  });

  it.runIf(process.platform === 'win32')('gets letters of all languages from Windows', async () => {
    const text =
      "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [Console]::Out.Write('C:\\' + [char]0x00fc + [char]0x65e5)";
    expect(await pickFolder(['powershell.exe', ['-NoProfile', '-Command', text]])).toBe('C:\\ü日');
  });
});

describe('moving between folders', () => {
  it('opens another folder, lists both, and refuses what is not a folder', async () => {
    const recent = createRecent(join(dir, 'home2', 'recent.json'));
    const one = join(dir, 'one');
    const two = join(dir, 'two');
    const host = await createHost(one, 4399, { recent, pick: async () => two });
    const get = (path: string) =>
      host.fetch(new Request(`http://localhost:4399${path}`, { headers: local }));
    const post = (path: string, body: unknown) =>
      host.fetch(
        new Request(`http://localhost:4399${path}`, {
          method: 'POST',
          headers: { ...local, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
    try {
      expect(((await (await get('/api/project')).json()) as ProjectInfo).name).toBe('one');
      expect(await (await post('/api/projects/pick', {})).json()).toEqual({ path: two });

      expect((await post('/api/projects/open', { path: join(dir, 'missing') })).status).toBe(400);
      expect((await post('/api/projects/open', { path: 'two' })).status).toBe(400);
      expect((await post('/api/projects/open', {})).status).toBe(400);
      expect(((await (await get('/api/project')).json()) as ProjectInfo).name).toBe('one');

      const moved = (await (await post('/api/projects/open', { path: two })).json()) as ProjectList;
      expect(moved.current).toBe(two);
      expect(moved.recent.map((item) => item.name)).toEqual(['two', 'one']);
      expect(((await (await get('/api/project')).json()) as ProjectInfo).name).toBe('two');

      // The folder that was left is free again: a second server may take it.
      const other = await createHost(one, 4398, { recent });
      expect((await post('/api/projects/open', { path: one })).status).toBe(409);
      other.close();
    } finally {
      host.close();
    }
  });

  it('answers only local pages', async () => {
    const recent = createRecent(join(dir, 'home3', 'recent.json'));
    const host = await createHost(join(dir, 'one'), 4397, { recent, pick: async () => null });
    try {
      const away = await host.fetch(
        new Request('http://localhost:4397/api/projects', { headers: { host: 'evil.example' } }),
      );
      expect(away.status).toBe(403);
      const cross = await host.fetch(
        new Request('http://localhost:4397/api/projects/open', {
          method: 'POST',
          headers: { ...local, host: 'localhost:4397', 'sec-fetch-site': 'cross-site' },
          body: '{}',
        }),
      );
      expect(cross.status).toBe(403);
    } finally {
      host.close();
    }
  });

  async function hostOn(
    folder: string,
    name: string,
    pick = async (): Promise<string | null> => null,
  ) {
    const recent = createRecent(join(dir, name, 'recent.json'));
    const host = await createHost(folder, 4396, { recent, pick });
    const send = (method: string, path: string, body?: unknown, headers = {}) =>
      Promise.resolve(
        host.fetch(
          new Request(`http://localhost:4396${path}`, {
            method,
            headers: { ...local, 'content-type': 'application/json', ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
          }),
        ),
      );
    const open = (path: string) => send('POST', '/api/projects/open', { path });
    const info = async () => (await (await send('GET', '/api/project')).json()) as ProjectInfo;
    return { host, send, open, info };
  }

  it('keeps a plain folder plain when it is opened again, also under another spelling', async () => {
    const one = join(dir, 'one');
    const { host, send, open, info } = await hostOn(one, 'h4');
    try {
      expect((await open(process.platform === 'win32' ? one.toUpperCase() : one)).status).toBe(200);
      expect((await info()).root).toBe(one);
      await open(join(dir, 'two'));
      await open(one);
      expect(await info()).toMatchObject({ name: 'one', plainFolder: true });
      expect((await send('POST', '/api/snapshots', {})).status).toBe(200);
    } finally {
      host.close();
    }
  });

  it('ends in the last folder asked for, and keeps no other', async () => {
    const [one, two, three] = ['one', 'two', 'Größe 日本 3'].map((name) => join(dir, name));
    await mkdir(three!, { recursive: true });
    const { host, open, info } = await hostOn(one!, 'h5');
    try {
      const answers = await Promise.all([
        open(two!),
        open(one!),
        open(join(dir, 'no')),
        open(three!),
      ]);
      expect(answers.map((answer) => answer.status)).toEqual([200, 200, 400, 200]);
      expect((await info()).root).toBe(three);
      const others = [await hostOn(one!, 'h6'), await hostOn(two!, 'h6')];
      others.forEach((other) => other.host.close());
      await expect(hostOn(three!, 'h6')).rejects.toThrow('already open');
    } finally {
      host.close();
    }
    (await hostOn(three!, 'h6')).host.close();
  });

  it('keeps the old folder working and claimed when the new one fails', async () => {
    const { host, open, info, send } = await hostOn(join(dir, 'one'), 'h7');
    const other = await hostOn(join(dir, 'two'), 'h8');
    try {
      expect((await open(join(dir, 'two'))).status).toBe(409);
      expect((await info()).name).toBe('one');
      expect((await send('GET', '/api/map')).status).toBe(200);
      await expect(hostOn(join(dir, 'one'), 'h9')).rejects.toThrow('already open');
    } finally {
      other.host.close();
      host.close();
    }
  });

  it('finishes a request in the old folder before giving it back', async () => {
    const one = join(dir, 'one');
    const { host, open, send } = await hostOn(one, 'h10');
    try {
      let go = (): void => undefined;
      const refs = host.project().git.refs;
      let started = (): void => undefined;
      const running = new Promise<void>((done) => (started = done));
      host.project().git.refs = async (): Promise<RefList> => {
        started();
        await new Promise<void>((done) => (go = done));
        return refs();
      };
      const slow = send('GET', '/api/refs');
      await running;
      await open(join(dir, 'two'));
      await expect(hostOn(one, 'h11')).rejects.toThrow('already open');
      go();
      const answer = await slow;
      expect(answer.status).toBe(200);
      expect(decodeURIComponent(answer.headers.get(PROJECT_HEADER) ?? '')).toBe(one);
      (await hostOn(one, 'h11')).host.close();
    } finally {
      host.close();
    }
  });

  it('refuses a page that means another folder', async () => {
    const { host, open, send } = await hostOn(join(dir, 'one'), 'h12');
    try {
      const name = (await send('GET', '/api/project')).headers.get(PROJECT_HEADER) ?? '';
      const as = { [PROJECT_HEADER]: name };
      expect((await send('GET', '/api/project', undefined, as)).status).toBe(200);
      await open(join(dir, 'two'));
      expect((await send('PUT', '/api/overlay', {}, as)).status).toBe(409);
    } finally {
      host.close();
    }
  });

  it('refuses a whole disk, the home folder and what is above it', async () => {
    const { host, open, info } = await hostOn(join(dir, 'one'), 'h13');
    try {
      const paths = [homedir(), dirname(homedir()), parse(homedir()).root];
      if (process.platform === 'win32') paths.push(homedir().toUpperCase(), `\\\\?\\${homedir()}`);
      for (const path of paths) expect((await open(path)).status, path).toBe(400);
      expect((await info()).name).toBe('one');
      await expect(hostOn(homedir(), 'h14')).rejects.toThrow('Choose the folder of one project');
    } finally {
      host.close();
    }
  });

  it('answers other requests while the dialog is open, and limits every request', async () => {
    let close = (): void => undefined;
    const pick = () => new Promise<string | null>((done) => (close = () => done(null)));
    const { host, send, info } = await hostOn(join(dir, 'one'), 'h15', pick);
    try {
      const picking = send('POST', '/api/projects/pick', {});
      expect((await info()).name).toBe('one');
      close();
      const answer = await picking;
      expect(await answer.json()).toEqual({ path: null });
      expect(answer.headers.get('content-security-policy')).toContain("default-src 'self'");
      const big = await send('POST', '/api/projects/open', { path: 'x'.repeat(9_000_000) });
      expect(big.status).toBe(413);
    } finally {
      host.close();
    }
  });
});
