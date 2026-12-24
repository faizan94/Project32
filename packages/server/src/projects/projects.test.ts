import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ProjectInfo, ProjectList } from '@p32/core';
import { createHost } from './host.ts';
import { dialogCommand } from './pickFolder.ts';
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
});
