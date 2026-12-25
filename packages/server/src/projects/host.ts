import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, parse, relative, resolve } from 'node:path';
import { PROJECT_HEADER, type OpenProjectRequest, type ProjectList } from '@p32/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { createApp, localOnly, pagePolicy, sizeLimit } from '../app.ts';
import { claimFolder, folderKey } from '../claim.ts';
import { HttpError } from '../errors.ts';
import { createProject, type Project } from '../project.ts';
import { pickFolder } from './pickFolder.ts';
import { createRecent, type Recent } from './recent.ts';

interface Open {
  /** The same for every way to name this folder. */
  key: string;
  project: Project;
  app: Hono;
  release: () => void;
  /** Requests that are being answered. They may still save something. */
  busy: number;
}

export interface HostOptions {
  recent?: Recent;
  pick?: () => Promise<string | null>;
  webDist?: string;
}

/** The map reads every file in a folder, so a whole disk or home folder would never finish. */
async function refuseTooBig(root: string): Promise<void> {
  const home = await folderKey(homedir()).catch(() => homedir());
  const inside = relative(await folderKey(root), home);
  const holdsHome = !isAbsolute(inside) && inside.split(/[\\/]/)[0] !== '..';
  if (holdsHome || parse(root).root === root) {
    throw new HttpError(
      400,
      `${root} is a whole disk or home folder. Choose the folder of one project.`,
    );
  }
}

const OpenBody = z.object({ path: z.string().min(1).max(4096) });

/**
 * One server that can move from one project folder to another.
 * Everything about a single project stays in its own app. This only swaps which one answers.
 */
export async function createHost(folder: string, port: number, options: HostOptions = {}) {
  const recent = options.recent ?? createRecent();
  const pick = options.pick ?? pickFolder;

  // Folders this server has. Those that are not the current one are only finishing their requests.
  const held = new Set<Open>();

  async function load(root: string): Promise<Open> {
    await refuseTooBig(root);
    const key = await folderKey(root);
    // Back to a folder that is still finishing. It is claimed already, by this server.
    const back = [...held].find((item) => item.key === key);
    if (back) return back;
    // Claimed first: two servers on one folder would overwrite each other's decisions.
    const release = await claimFolder(root, port);
    try {
      const project = await createProject(root);
      const app = createApp(project, options.webDist);
      const opened: Open = { key, project, app, release, busy: 0 };
      held.add(opened);
      return opened;
    } catch (error) {
      release();
      throw error;
    }
  }

  /** Gives a folder back once it was left and nothing can be saved in it any more. */
  function letGo(item: Open): void {
    if (item === current || item.busy > 0 || !held.delete(item)) return;
    item.release();
  }

  let current = await load(resolve(folder));
  await recent.add(current.project.root).catch(() => undefined);
  // One move at a time, so a second one cannot start from a folder that is being left.
  let moving: Promise<unknown> = Promise.resolve();

  async function open(path: string): Promise<void> {
    if (!isAbsolute(path)) throw new HttpError(400, 'Give the full path of the folder.');
    const root = resolve(path);
    const info = await stat(root).catch(() => null);
    if (!info?.isDirectory()) throw new HttpError(400, `This is not a folder: ${root}`);
    if (/^[\\/]{2}[.?][\\/]/.test(root))
      throw new HttpError(400, 'Give the normal path of the folder.');
    let next: Open;
    try {
      next = await load(root);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(409, (error as Error).message);
    }
    const last = current;
    current = next;
    letGo(last);
    await recent.add(next.project.root).catch(() => undefined);
  }

  const list = async (): Promise<ProjectList> => ({
    current: current.project.root,
    recent: await recent.list(),
  });

  const api = new Hono();
  api.use('*', pagePolicy, localOnly, sizeLimit);
  api.get('/', async (c) => c.json(await list()));
  api.post('/pick', async (c) => {
    try {
      return c.json({ path: await pick() });
    } catch (error) {
      throw new HttpError(409, (error as Error).message);
    }
  });
  api.post('/open', async (c) => {
    const body: OpenProjectRequest = OpenBody.parse(await c.req.json());
    const step = moving.then(() => open(body.path));
    moving = step.catch(() => undefined);
    await step;
    return c.json(await list());
  });
  api.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return c.json({ error: 'A folder path is needed.' }, 400);
    return c.json({ error: error.message || 'Something went wrong.' }, 500);
  });

  const host = new Hono();
  host.route('/api/projects', api);
  host.all('*', async (c) => {
    // Taken once, so a move during this request cannot send it to the other folder.
    const open = current;
    const name = encodeURIComponent(open.project.root);
    const isApi = c.req.path.startsWith('/api/');
    // A tab that was open before a move still thinks it is in the old folder.
    // It says which folder it means, and is refused when that is no longer the open one.
    const meant = c.req.header(PROJECT_HEADER);
    if (isApi && meant && meant !== name) {
      return c.json({ error: 'Another project is open now. Reload this page.' }, 409);
    }
    open.busy += 1;
    try {
      const answer = await open.app.fetch(c.req.raw);
      if (!isApi) return answer;
      const headers = new Headers(answer.headers);
      headers.set(PROJECT_HEADER, name);
      return new Response(answer.body, { status: answer.status, headers });
    } finally {
      open.busy -= 1;
      letGo(open);
    }
  });

  return {
    fetch: host.fetch,
    project: () => current.project,
    /** Gives every folder back. Call when the server stops. */
    close: () => held.forEach((item) => item.release()),
  };
}
