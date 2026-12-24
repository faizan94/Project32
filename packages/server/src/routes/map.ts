import { Hono } from 'hono';
import { OverlaySchema, WORKTREE, type FileContent, type FilePatch, type MapDiff } from '@p32/core';
import { languageOf } from '@p32/reader-code';
import { bad } from '../errors.ts';
import type { Project } from '../project.ts';

/** Paths come from the browser, so they must stay inside the project. */
export function safePath(path: string | undefined): string {
  if (
    !path ||
    path.startsWith('/') ||
    /^[a-zA-Z]:/.test(path) ||
    path.split(/[\\/]/).includes('..')
  ) {
    throw bad('Bad file path.');
  }
  return path.replace(/\\/g, '/');
}

// Files on disk may use Windows line ends while commits do not. Compare like with like.
const unix = (text: string): string => text.replace(/\r\n/g, '\n');

/** Both sides of one changed file. */
export async function filePatch(project: Project, diff: MapDiff, path: string): Promise<FilePatch> {
  const change = diff.files.find((file) => file.path === path);
  if (!change) throw bad(`${path} did not change between these two points.`);
  const [before, after] = change.binary
    ? [null, null]
    : await Promise.all([
        change.status === 'added'
          ? null
          : project.git.fileAt(diff.base.sha, change.oldPath ?? path),
        change.status === 'removed' ? null : project.git.fileAt(diff.head.sha, path),
      ]);
  const patch: FilePatch = {
    path,
    before: unix(before ?? ''),
    after: unix(after ?? ''),
    language: languageOf(path),
    binary: change.binary,
  };
  if (change.oldPath) patch.oldPath = change.oldPath;
  // Git saw a change but there is no text difference to show.
  if (!change.binary && change.status === 'modified' && patch.before === patch.after) {
    patch.note =
      'The text is the same. The file mode, a link target or a submodule version changed.';
  }
  return patch;
}

export function mapRoutes(project: Project): Hono {
  const app = new Hono();
  const { git, store } = project;

  app.get('/project', async (c) => c.json(await project.info()));

  app.get('/refs', async (c) => {
    return c.json(await git.refs());
  });

  app.post('/snapshots', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { note?: unknown };
    await project.snapshot(typeof body.note === 'string' ? body.note.slice(0, 200) : '');
    return c.json(await git.refs());
  });

  app.get('/map', async (c) => c.json(await project.mapAt(c.req.query('ref'))));

  app.get('/file', async (c) => {
    const path = safePath(c.req.query('path'));
    const ref = c.req.query('ref') || WORKTREE;
    const text = await git.fileAt(ref, path).catch((error: Error) => {
      throw bad(error.message.split('\n')[0] ?? 'Cannot read this file.');
    });
    const body: FileContent = {
      path,
      ref,
      text: unix(text ?? ''),
      language: languageOf(path),
      missing: text === null,
    };
    return c.json(body);
  });

  app.get('/diff', async (c) => {
    const base = c.req.query('base');
    const head = c.req.query('head');
    if (!base || !head) throw bad('Both base and head are needed.');
    return c.json(await project.diff(base, head));
  });

  app.get('/patch', async (c) => {
    const base = c.req.query('base');
    const head = c.req.query('head');
    if (!base || !head) throw bad('Both base and head are needed.');
    return c.json(
      await filePatch(project, await project.diff(base, head), safePath(c.req.query('path'))),
    );
  });

  app.get('/overlay', async (c) => c.json(await store.readOverlay()));

  app.put('/overlay', async (c) => {
    const parsed = OverlaySchema.safeParse(await c.req.json());
    if (!parsed.success) throw bad('The overlay has a wrong shape.');
    await store.writeOverlay(parsed.data);
    return c.json(parsed.data);
  });

  return app;
}
