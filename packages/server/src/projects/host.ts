import { stat } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { PROJECT_HEADER, type OpenProjectRequest, type ProjectList } from '@p32/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { createApp, localOnly } from '../app.ts';
import { claimFolder } from '../claim.ts';
import { HttpError } from '../errors.ts';
import { createProject, type Project } from '../project.ts';
import { pickFolder } from './pickFolder.ts';
import { createRecent, type Recent } from './recent.ts';

interface Open {
  project: Project;
  app: Hono;
  release: () => void;
}

export interface HostOptions {
  recent?: Recent;
  pick?: () => Promise<string | null>;
  webDist?: string;
}

const OpenBody = z.object({ path: z.string().min(1).max(4096) });

/**
 * One server that can move from one project folder to another.
 * Everything about a single project stays in its own app. This only swaps which one answers.
 */
export async function createHost(folder: string, port: number, options: HostOptions = {}) {
  const recent = options.recent ?? createRecent();
  const pick = options.pick ?? pickFolder;

  async function load(root: string): Promise<Open> {
    // Claimed first: two servers on one folder would overwrite each other's verdicts.
    const release = await claimFolder(root, port);
    try {
      const project = await createProject(root);
      return { project, app: createApp(project, options.webDist), release };
    } catch (error) {
      release();
      throw error;
    }
  }

  let current = await load(folder);
  await recent.add(current.project.root).catch(() => undefined);
  // One move at a time, so a second one cannot start from a folder that is being left.
  let moving: Promise<unknown> = Promise.resolve();

  async function open(path: string): Promise<void> {
    if (!isAbsolute(path)) throw new HttpError(400, 'Give the full path of the folder.');
    const root = resolve(path);
    const info = await stat(root).catch(() => null);
    if (!info?.isDirectory()) throw new HttpError(400, `This is not a folder: ${root}`);
    if (root === current.project.root) return;
    let next: Open;
    try {
      next = await load(root);
    } catch (error) {
      throw new HttpError(409, (error as Error).message);
    }
    const last = current;
    current = next;
    last.release();
    await recent.add(root).catch(() => undefined);
  }

  const list = async (): Promise<ProjectList> => ({
    current: current.project.root,
    recent: await recent.list(),
  });

  const api = new Hono();
  api.use('*', localOnly);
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
  // A tab that was open before a move still thinks it is in the old folder.
  // It says which folder it means, and is refused when that is no longer the open one.
  host.use('/api/*', async (c, next) => {
    const meant = c.req.header(PROJECT_HEADER);
    const open = encodeURIComponent(current.project.root);
    if (meant && meant !== open) {
      return c.json({ error: 'Another folder is open now. Reload this page.' }, 409);
    }
    await next();
    c.header(PROJECT_HEADER, open);
  });
  host.all('*', (c) => current.app.fetch(c.req.raw));

  return {
    fetch: host.fetch,
    project: () => current.project,
    /** Gives the open folder back. Call when the server stops. */
    close: () => current.release(),
  };
}
