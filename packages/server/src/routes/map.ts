import { Hono } from 'hono';
import { z } from 'zod';
import {
  OverlaySchema,
  WORKTREE,
  type FetchResult,
  type FileContent,
  type FilePatch,
} from '@p32/core';
import { languageOf } from '@p32/reader-code';
import { bad } from '../errors.ts';
import type { ChangedFile, Project } from '../project.ts';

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

const SnapshotBody = z.object({ note: z.string().optional() });

// Files on disk may use Windows line ends while commits do not. Compare like with like.
const unix = (text: string): string => text.replace(/\r\n/g, '\n');

/** One changed file as the UI draws it. */
export function filePatch(found: ChangedFile): FilePatch {
  const { file: change, before, after, fingerprint, blocked } = found;
  const texts = [before, after].filter((text) => text !== null);
  // Git also calls a file binary when .gitattributes says so. Text must not hide behind that.
  const binary = change.binary && (texts.length === 0 || texts.some((text) => text.binary));
  const patch: FilePatch = {
    path: change.path,
    fingerprint,
    before: binary ? '' : unix(before?.text ?? ''),
    after: binary ? '' : unix(after?.text ?? ''),
    language: languageOf(change.path),
    binary,
  };
  if (change.oldPath) patch.oldPath = change.oldPath;
  if (blocked) return { ...patch, locked: true, note: blocked };
  if (binary) return patch;

  const notes: string[] = [];
  if (change.binary)
    notes.push('Git is told to treat this file as binary, so its lines are not counted.');
  if (texts.some((text) => !text.exact)) {
    patch.inexact = true;
    notes.push('This file is not valid UTF-8, so the text may not show every change.');
  } else if (patch.before === patch.after && !['added', 'removed'].includes(change.status)) {
    // Git saw a change but there is no text difference to show. Git does count changed line endings.
    if (before?.text !== after?.text) notes.push('Only the line endings changed.');
    else if (change.status === 'modified')
      notes.push(
        'The text is the same. The file mode, a link target or a submodule version changed.',
      );
  }
  if (notes.length > 0) patch.note = notes.join(' ');
  return patch;
}

export function mapRoutes(project: Project): Hono {
  const app = new Hono();
  const { git, store } = project;

  app.get('/project', async (c) => c.json(await project.info()));

  app.get('/refs', async (c) => {
    return c.json(await git.refs());
  });

  app.post('/refs/fetch', async (c) => {
    // One at a time: two fetches would fight over the same refs.
    const problems = await store.lock('fetch', () =>
      git.fetchBranches().catch((error: Error) => {
        throw bad(error.message);
      }),
    );
    project.refresh();
    const body: FetchResult = {
      ...(await git.refs()),
      fetchedAt: new Date().toISOString(),
      ...(problems.length > 0 ? { problem: problems.join(' ') } : {}),
    };
    return c.json(body);
  });

  app.post('/snapshots', async (c) => {
    // The note is optional, and so is the body.
    const body = SnapshotBody.nullable().safeParse(await c.req.json().catch(() => null));
    if (!body.success) throw bad('Bad request.');
    await project.snapshot(body.data?.note?.slice(0, 200) ?? '');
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
    const path = safePath(c.req.query('path'));
    return c.json(filePatch(await project.changedFile(base, head, path)));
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
