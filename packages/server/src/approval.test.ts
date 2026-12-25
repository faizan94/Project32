import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, utimesSync, watch } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMPTY, WORKTREE, fileId, type ChangePoint, type FilePatch, type MapDiff } from '@p32/core';
import {
  commitAll,
  git,
  makeRepo,
  openApp,
  pointOn,
  settle,
  tempFolder,
  writeIn,
} from './test-folder.ts';

// Ways an approval could say more than the person saw.

const history = (root: string, ...args: string[]) =>
  git(root, `--git-dir=${join(root, '.p32', 'history')}`, ...args);

/** A plain folder with a review where every point is accepted. */
async function readyToApprove(files: Record<string, string>, points?: ChangePoint[]) {
  const root = tempFolder();
  for (const [path, text] of Object.entries(files)) writeIn(root, path, text);
  const app = await openApp(root);
  const { data } = await app.start(EMPTY, WORKTREE);
  if (points) await app.project.saveReview({ ...data.review, points });
  await app.okAll(data);
  return { root, ...app, id: data.review.id };
}

describe('approving a plain folder', () => {
  it('refuses when a file is saved after the check, and saves nothing', async () => {
    const { root, project, id, close, state } = await readyToApprove({ 'a.ts': 'seen\n' });
    const before = history(root, 'rev-parse', 'HEAD');
    const snapshot = project.git.snapshot;
    // The very last moment before the files are read.
    project.git.snapshot = (...args) => {
      writeIn(root, 'a.ts', 'evil\n');
      writeIn(root, 'extra.ts', 'evil\n');
      return snapshot(...args);
    };
    const refused = await close(id);
    expect(refused.status).toBe(409);
    expect(refused.data.error).toContain('a.ts');
    expect(history(root, 'rev-parse', 'HEAD')).toBe(before);
    const after = await state(id);
    expect(after.data.review.approval).toBeUndefined();
    expect(after.data.standing).toMatchObject({
      stale: ['rest'],
      notCovered: ['a.ts', 'extra.ts'],
    });
  });

  it('never has unseen code in the snapshot, at whatever moment a file is saved', async () => {
    const files = Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`f${i + 10}.ts`, `seen ${i}\n`]),
    );
    const { root, id, close, state, okAll, call } = await readyToApprove(files, [
      pointOn(...Object.keys(files)),
    ]);
    // Saves at different steps git takes in the history folder, once it has started the snapshot.
    for (let step = 1; step <= 6; step += 1) {
      const seen = readFileSync(join(root, 'f69.ts'), 'utf8');
      let count = 0;
      const watcher = watch(join(root, '.p32', 'history'), { recursive: true }, (_, name) => {
        if (count > 0 || name?.startsWith('stage-')) count += 1;
        if (count === step * step) writeIn(root, 'f69.ts', `evil ${step}\n`);
      });
      const closed = await close(id);
      watcher.close();
      expect([200, 409]).toContain(closed.status);
      if (closed.status === 200) {
        const sha = closed.data.review.approval?.headSha ?? '';
        expect(history(root, 'show', `${sha}:f69.ts`)).toBe(seen.trim());
        await call('DELETE', `/reviews/${id}/approval`);
      }
      await settle();
      await okAll((await state(id)).data);
    }
  }, 60_000);

  it('works for two reviews at once, and for snapshots at once', async () => {
    const { root, id, close, start, okAll, call } = await readyToApprove({ 'a.ts': 'a\n' });
    const second = (await start(EMPTY, WORKTREE)).data;
    await okAll(second);
    const both = await Promise.all([close(id), close(second.review.id)]);
    expect(both.map(({ status }) => status)).toEqual([200, 200]);
    const saved = await Promise.all(
      ['x', 'y', 'z'].map((note) => call('POST', '/snapshots', { note })),
    );
    expect(saved.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(history(root, 'log', '--format=%s').split('\n')).toHaveLength(6);
  });

  it('accepts a snapshot without a body and refuses a wrong one', async () => {
    const { call } = await openApp(tempFolder());
    expect((await call('POST', '/snapshots', null)).status).toBe(200);
    expect((await call('POST', '/snapshots')).status).toBe(200);
    expect((await call('POST', '/snapshots', { note: 5 })).status).toBe(400);
  });
});

describe('a decision on older code', () => {
  it('does not count after an edit with the same size and write time', async () => {
    const { root, id, close } = await readyToApprove({ 'a.ts': 'x = 1\n' });
    // As unzip does: every file gets a fixed time.
    utimesSync(join(root, 'a.ts'), 1e9, 1e9);
    await settle();
    writeIn(root, 'a.ts', 'x = 9\n');
    utimesSync(join(root, 'a.ts'), 1e9, 1e9);
    expect((await close(id)).status).toBe(400);
  });

  it('does not count in a sub folder of a repo with the same file name at the top', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'a.ts', 'top\n');
    writeIn(root, 'pkg/a.ts', 'one\n');
    commitAll(root);
    writeIn(root, 'pkg/a.ts', 'two\n');
    const { start, okAll, state, close } = await openApp(join(root, 'pkg'));
    const made = await start('HEAD', WORKTREE);
    expect(made.status).toBe(200);
    await okAll(made.data);
    await settle();
    writeIn(root, 'pkg/a.ts', 'never seen\n');
    await settle();
    expect((await state(made.data.review.id)).data.standing.stale).toEqual(['rest']);
    expect((await close(made.data.review.id)).status).toBe(400);
  });

  it('is refused for names JavaScript has a built-in thing for', async () => {
    const root = tempFolder();
    writeIn(root, 'constructor', 'a\n');
    const { start, call, okAll, state } = await openApp(root);
    const { data } = await start(EMPTY, WORKTREE);
    expect(Object.keys(data.fingerprints)).toEqual(['constructor']);
    for (const path of ['toString', '__proto__']) {
      const at = `/reviews/${data.review.id}`;
      expect((await call('GET', `${at}/patch?path=${path}`)).status).toBe(400);
      const decision = { verdict: 'accepted', note: '', evidence: 'x' };
      expect((await call('PUT', `${at}/points/${path}/decision`, decision)).status).toBe(404);
    }
    expect((await okAll(data)).data.standing.canSign).toBe(true);
    expect((await state(data.review.id)).status).toBe(200);
  });
});

describe('a repo inside a plain folder', () => {
  it('has its files on the map, in the review and in the snapshot', async () => {
    const { root, id, close, start, call } = await readyToApprove({ 'a.ts': 'a\n' });
    writeIn(root, 'lib/b.ts', 'b\n');
    makeRepo(join(root, 'lib'));
    await settle();
    expect((await close(id)).status).toBe(400);
    const { data } = await call<MapDiff>('GET', `/reviews/${id}/diff`);
    expect(data.files.map(({ path }) => path)).toEqual(['a.ts', 'lib/b.ts']);
    expect(data.boxes[fileId('lib/b.ts')]?.status).toBe('added');
    await call('POST', '/snapshots', {});
    writeIn(root, 'lib/b.ts', 'b2\n');
    const next = await start('snapshots', WORKTREE);
    expect(Object.keys(next.data.fingerprints)).toEqual(['lib/b.ts']);
  });
});

describe('the map and the change list', () => {
  it('cover the same files in a plain folder', async () => {
    const root = tempFolder();
    writeIn(root, '.gitignore', 'gen/\n');
    writeIn(root, 'src/a.ts', "import '../gen/g.ts';\n");
    writeIn(root, 'gen/g.ts', 'x\n');
    writeIn(root, 'build/t.ts', 'x\n');
    writeIn(root, '.github/ci.ts', 'x\n');
    const { project, call, start } = await openApp(root);
    await call('POST', '/snapshots', {});
    writeIn(root, 'build/t.ts', 'y\n');
    const { id } = (await start('snapshots', WORKTREE)).data.review;
    const { data } = await call<MapDiff>('GET', `/reviews/${id}/diff`);
    expect(data.files.map(({ path }) => path)).toEqual(['build/t.ts']);
    expect(data.lines).toEqual({});
    expect(data.boxes[fileId('build/t.ts')]?.status).toBe('changed');
    const [disk, saved] = await Promise.all([project.mapAt(), project.mapAt('snapshots')]);
    expect(disk.boxes.map(({ id }) => id)).toEqual(saved.boxes.map(({ id }) => id));
  });
});

describe('starting the server', () => {
  it('works in a sub folder of a repo and in a folder that repo ignores', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, '.gitignore', 'work/\n');
    writeIn(root, 'pkg/a.ts', 'a\n');
    writeIn(root, 'work/b.ts', 'b\n');
    commitAll(root);
    const inside = await openApp(join(root, 'pkg'));
    expect((await inside.call('GET', '/project')).data).toMatchObject({ plainFolder: false });
    const ignored = await openApp(join(root, 'work'));
    expect((await ignored.call('GET', '/project')).data).toMatchObject({ plainFolder: true });
    const { data } = await ignored.start(EMPTY, WORKTREE);
    expect(Object.keys(data.fingerprints)).toEqual(['b.ts']);
  });
});

describe('a closed review', () => {
  it('is not "moved on" after a send back with files nobody looked at', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    const { start, close, call } = await openApp(root);
    const { data } = await start(EMPTY, WORKTREE);
    await call('POST', `/reviews/${data.review.id}/points`);
    const closed = await close(data.review.id, 'rejected');
    expect(closed.data.movedOn).toBe(false);
    expect(closed.data.standing).toMatchObject({ open: ['rest'], notCovered: ['a.ts'] });
  });

  it('is not "moved on" after committing exactly what was approved', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'a.ts', 'one\n');
    commitAll(root);
    writeIn(root, 'a.ts', 'two\n');
    const { start, okAll, close, state } = await openApp(root);
    const { data } = await start('main', WORKTREE);
    await okAll(data);
    await close(data.review.id);
    commitAll(root);
    await settle();
    expect((await state(data.review.id)).data.movedOn).toBe(false);
    writeIn(root, 'a.ts', 'three\n');
    await settle();
    expect((await state(data.review.id)).data.movedOn).toBe(true);
  });

  it('keeps showing the approved files of a plain folder', async () => {
    const { root, id, close, call } = await readyToApprove({ 'a.ts': 'approved\n' });
    await close(id);
    writeIn(root, 'a.ts', 'later\n');
    writeIn(root, 'b.ts', 'later\n');
    await settle();
    const diff = await call<MapDiff>('GET', `/reviews/${id}/diff`);
    expect(diff.data.files.map(({ path }) => path)).toEqual(['a.ts']);
    const patch = await call<FilePatch>('GET', `/reviews/${id}/patch?path=a.ts`);
    expect(patch.data.after).toBe('approved\n');
  });

  it('stays approved when it cannot be reopened because the branch is gone', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'a.ts', 'one\n');
    commitAll(root);
    git(root, 'checkout', '-q', '-b', 'topic');
    writeIn(root, 'a.ts', 'two\n');
    commitAll(root);
    git(root, 'checkout', '-q', 'main');
    const { start, okAll, close, state, call } = await openApp(root);
    const { data } = await start('main', 'topic');
    await okAll(data);
    await close(data.review.id);
    git(root, 'branch', '-D', 'topic');
    await settle();
    expect((await call('DELETE', `/reviews/${data.review.id}/approval`)).status).toBe(400);
    expect((await state(data.review.id)).data.review.approval?.verdict).toBe('approved');
    expect(readFileSync(join(root, data.recordPath), 'utf8')).toContain('State: signed off');
  });
});

describe('a plain folder that becomes a repo', () => {
  it('keeps its open and closed reviews, and the snapshots stay out of git', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'one\n');
    // From an older version of this tool.
    writeIn(root, '.p32/.gitignore', 'cache/\nmine\n');
    const before = await openApp(root);
    await before.call('POST', '/snapshots', {});
    writeIn(root, 'a.ts', 'two\n');
    const { data } = await before.start('snapshots', WORKTREE);
    await before.okAll(data);
    makeRepo(root);
    expect(git(root, 'ls-files', '-o', '--exclude-standard')).not.toContain('history');
    expect(readFileSync(join(root, '.p32/.gitignore'), 'utf8')).toBe(
      'cache/\nmine\n.gitignore\noverlay.json\nreviews/\nartifacts/\nhistory/\n*.tmp\n',
    );

    // A new process, because this one still ties the folder to its history.
    const script = `
      import { createProject } from ${JSON.stringify(new URL('./project.ts', import.meta.url).href)};
      const project = await createProject(${JSON.stringify(root)});
      const review = await project.store.readReview(${JSON.stringify(data.review.id)});
      const state = await project.reviewState(review);
      console.log(JSON.stringify([(await project.info()).plainFolder, state.standing.canSign]));`;
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', script],
      { cwd: join(import.meta.dirname, '../../..') },
    );
    let out = '';
    child.stdout.on('data', (piece) => (out += piece));
    await once(child, 'close');
    expect(JSON.parse(out)).toEqual([false, true]);
  });
});

describe.runIf(process.platform === 'win32')('files held by another program', () => {
  async function hold(path: string, share: 'None' | 'Read') {
    const script = `$f=[IO.File]::Open('${path}','Open','Read','${share}'); 'ready'; [Console]::In.ReadLine()`;
    const child = spawn('powershell', ['-NoProfile', '-Command', script]);
    await once(child.stdout, 'data');
    return async () => {
      child.stdin.end('\n');
      await once(child, 'close');
    };
  }

  it('shows a locked file but takes no OK for it', async () => {
    const root = tempFolder();
    writeIn(root, 'a.ts', 'a\n');
    writeIn(root, 'app.db', 'x\n');
    const { start, okAll, call, close } = await openApp(root);
    const free = await hold(join(root, 'app.db'), 'None');
    try {
      const { status, data } = await start(EMPTY, WORKTREE);
      expect(status).toBe(200);
      expect(Object.keys(data.fingerprints)).toEqual(['a.ts', 'app.db']);
      expect((await okAll(data)).status).toBe(409);
      expect((await close(data.review.id)).status).toBe(400);
      const patch = await call<FilePatch>('GET', `/reviews/${data.review.id}/patch?path=app.db`);
      expect(patch.data.note).toContain('cannot be read');
    } finally {
      await free();
    }
  });

  it('saves the approval even when the readable copy cannot be written', async () => {
    const { root, id, close, state, call } = await readyToApprove({ 'a.ts': 'a\n' });
    const record = join(root, '.p32', 'reviews', `${id}.md`);
    const free = await hold(record, 'Read');
    const closed = await close(id).finally(free);
    expect(closed.status).toBe(200);
    expect(closed.data.recordProblem).toContain(`${id}.md`);
    expect((await state(id)).data.review.approval?.verdict).toBe('approved');
    // The next change writes it again.
    await call('DELETE', `/reviews/${id}/approval`);
    await close(id);
    expect(readFileSync(record, 'utf8')).toContain('State: signed off');
  });
});

describe('a patch', () => {
  it('has the fingerprint of its own text, whatever is saved between two reads', async () => {
    const root = tempFolder();
    makeRepo(root);
    // Git for Windows changes line ends on the way in, so the text on disk is not what is hashed.
    git(root, 'config', 'core.autocrlf', 'true');
    writeIn(root, 'a.ts', 'start\r\n');
    commitAll(root);
    writeIn(root, 'a.ts', 'version 0\r\n');
    const { start, state, call } = await openApp(root);
    const { id } = (await start('HEAD', WORKTREE)).data.review;
    // Two reviews of one file, so a read of one can meet a read of the other.
    const other = (await start('HEAD', WORKTREE)).data.review.id;
    const patches = [id, other].map((review) => `/reviews/${review}/patch?path=a.ts`);
    const texts = new Map<string, string>();
    for (let version = 1; version <= 8; version += 1) {
      // Reads run while the file is saved, and nothing waits for the reads that are kept a moment.
      const reads = patches.map((path) => call<FilePatch>('GET', path));
      writeIn(root, 'a.ts', `version ${version}\r\n`);
      reads.push(...patches.map((path) => call<FilePatch>('GET', path)));
      for (const { data } of await Promise.all(reads)) {
        expect(data.after).toMatch(/^version \d\n$/);
        expect(texts.get(data.fingerprint) ?? data.after).toBe(data.after);
        texts.set(data.fingerprint, data.after);
      }
    }
    // One fingerprint per text too, and the last one is the one of the review.
    expect(new Set(texts.values()).size).toBe(texts.size);
    await settle();
    const { data } = await call<FilePatch>('GET', patches[0] ?? '');
    expect(data.after).toBe('version 8\n');
    expect((await state(id)).data.fingerprints).toEqual({ 'a.ts': data.fingerprint });
  });

  it('has the same fingerprint as the review, for every kind of change', async () => {
    const root = tempFolder();
    makeRepo(root);
    writeIn(root, 'edit.ts', 'a\n');
    writeIn(root, 'gone.ts', 'b\n');
    writeIn(root, 'old.ts', 'moved\n'.repeat(9));
    commitAll(root);
    git(root, 'checkout', '-q', '-b', 'topic');
    writeIn(root, 'edit.ts', 'a2\n');
    writeIn(root, 'new.ts', 'n\n');
    git(root, 'mv', 'old.ts', 'moved.ts');
    git(root, 'rm', '-q', 'gone.ts');
    commitAll(root);
    const { start, call } = await openApp(root);
    const onBranch = (await start('main', 'topic')).data;
    git(root, 'checkout', '-q', '--detach');
    git(root, 'reset', '-q', '--soft', 'main');
    await settle();
    const onDisk = (await start('main', WORKTREE)).data;
    expect(onDisk.fingerprints).toEqual(onBranch.fingerprints);
    for (const { review, fingerprints } of [onBranch, onDisk]) {
      const got: Record<string, string> = {};
      for (const path of Object.keys(fingerprints)) {
        const { data } = await call<FilePatch>('GET', `/reviews/${review.id}/patch?path=${path}`);
        got[path] = data.fingerprint;
        if (path === 'moved.ts') expect(data.before).toBe('moved\n'.repeat(9));
      }
      expect(got).toEqual(fingerprints);
    }
    const missing = `/reviews/${onBranch.review.id}/patch?path=nope.ts`;
    expect((await call('GET', missing)).status).toBe(400);
  });

  it('says so when only the line endings changed', async () => {
    const root = tempFolder();
    writeIn(root, 'a.sh', 'a\nb\n');
    const { call, start } = await openApp(root);
    await call('POST', '/snapshots', {});
    writeIn(root, 'a.sh', 'a\r\nb\r\n');
    const { id } = (await start('snapshots', WORKTREE)).data.review;
    const { data } = await call<FilePatch>('GET', `/reviews/${id}/patch?path=a.sh`);
    expect(data.note).toBe('Only the line endings changed.');
    expect(existsSync(join(root, '.git'))).toBe(false);
  });
});
