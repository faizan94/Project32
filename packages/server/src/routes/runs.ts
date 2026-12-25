import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { Hono } from 'hono';
import { z } from 'zod';
import { PRODUCT, outcomeOf, type Example, type Run, type Runner } from '@p32/core';
import { createNodeRunner } from '@p32/runner-node';
import { hidesErrors } from '../ai/examples.ts';
import { HttpError, bad } from '../errors.ts';
import { pool, type Project } from '../project.ts';
import { hash } from '../store.ts';
import { createReviewing, mustBeOpen, now, parse } from '../reviewing.ts';

const RunsBody = z.object({
  agreed: z.literal(true, 'Running code needs your yes.'),
  exampleIds: z.array(z.string()).optional(),
});

const TIME_LIMIT_MS = 10_000;
const AT_ONCE = 4;
const HIDES_ERRORS =
  'its script catches errors, so its value could be a guess. Let the AI write the examples again.';
// What is kept of all that the code printed.
const MAX_OUTPUT = 4_000;
const kept = (output: string): string =>
  output.length > MAX_OUTPUT
    ? `${output.slice(0, MAX_OUTPUT)}\n(cut here, there was more)`
    : output;

/** Runs the examples of a review. The only place where code of the project is started. */
export function runRoutes(project: Project, runner: Runner = createNodeRunner()): Hono {
  const app = new Hono();
  const { load, note, update } = createReviewing(project);
  let busy = false;

  app.post('/reviews/:id/runs', async (c) => {
    const body = parse(RunsBody, await c.req.json());
    const review = await load(c.req.param('id'));
    mustBeOpen(review);
    const wanted = body.exampleIds && new Set(body.exampleIds);
    const examples = (review.examples ?? []).filter(({ id }) => !wanted || wanted.has(id));
    if (examples.length === 0) throw bad('There are no examples to run.');
    const reason = runner.problem();
    if (reason) throw new HttpError(503, reason);
    if (busy) throw new HttpError(409, 'Examples are running already. Wait until they are done.');

    const signal = c.req.raw.signal;
    busy = true;
    try {
      project.refresh();
      const { version, baseSha, headSha, blocked } = await project.reviewChange(review);
      const [locked] = Object.keys(blocked);
      if (locked) throw new HttpError(409, `${locked} cannot be read, so nothing was run.`);
      const runs = await runBoth(project, runner, examples, { baseSha, headSha, version }, signal);

      const state = await update(review.id, async (latest) => {
        mustBeOpen(latest);
        project.refresh();
        if ((await project.reviewChange(latest)).version !== version)
          throw new HttpError(409, 'The code changed while the examples ran. Run them again.');
        // An example that was drafted again meanwhile has another id.
        const known = new Set((latest.examples ?? []).map(({ id }) => id));
        const fresh = runs.filter(({ exampleId }) => known.has(exampleId));
        const again = new Set(fresh.map(({ exampleId }) => exampleId));
        latest.runs = [
          ...(latest.runs ?? []).filter(({ exampleId }) => !again.has(exampleId)),
          ...fresh,
        ];
        const results = (latest.examples ?? [])
          .filter(({ id }) => again.has(id))
          .map((example) => outcomeOf(example, fresh, version).result);
        const count = (wanted: string): number => results.filter((is) => is === wanted).length;
        // In the log too, so a failure stays known when a later run or draft replaces it.
        const detail = `agreed to run examples: ${examples.length}. Passed ${count('passed')}, failed ${count('failed')}, did not run ${count('not tried')}.`;
        return note(latest, { type: 'runs', detail });
      });
      return c.json(state);
    } catch (error) {
      throw signal.aborted ? new HttpError(409, 'The run was stopped.') : error;
    } finally {
      busy = false;
    }
  });

  return app;
}

interface Sides {
  baseSha: string;
  headSha: string;
  version: string;
}

/** Runs each example on the code before and after, in copies that are gone afterwards. */
async function runBoth(
  project: Project,
  runner: Runner,
  examples: Example[],
  { baseSha, headSha, version }: Sides,
  signal: AbortSignal,
): Promise<Run[]> {
  // The real path: on Windows the temp folder can have a short name, which Node does not allow.
  const place = await realpath(tmpdir());
  const start = `${PRODUCT.id}-run-${hash(project.root).slice(0, 12)}-`;
  // One run at a time and one server per folder, so an older copy is left from a crash.
  for (const name of (await readdir(place)).filter((name) => name.startsWith(start)))
    await rm(join(place, name), { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  const temp = await mkdtemp(join(place, start));
  try {
    const packages = await sharedPackages(project.root);
    const sides = await allDone(
      [
        { side: 'base' as const, sha: baseSha },
        { side: 'head' as const, sha: headSha },
      ],
      2,
      async ({ side, sha }) => {
        const dir = join(temp, side);
        await mkdir(dir);
        await project.git.copyTo(sha, dir);
        // The version may bring its own. Without any, an example says which package it needs.
        if (packages)
          await symlink(packages, join(dir, 'node_modules'), 'junction').catch(() => {});
        return { side, sha, dir };
      },
    );
    const jobs = examples.flatMap(({ id, script }) => sides.map((at) => ({ ...at, id, script })));
    return await allDone(jobs, AT_ONCE, async ({ id, script, side, sha, dir }): Promise<Run> => {
      const answer = hidesErrors(script)
        ? { problem: HIDES_ERRORS, output: '', ms: 0 }
        : await runner.run({ dir, script, timeoutMs: TIME_LIMIT_MS, signal });
      return {
        exampleId: id,
        side,
        version,
        sha,
        at: now(),
        ...answer,
        output: kept(answer.output),
      };
    });
  } finally {
    // Links are removed, never followed. The packages of the person stay.
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

/** Like pool, but an error waits until all are done: a copy cannot be deleted while it is in use. */
async function allDone<T, R>(items: T[], size: number, task: (item: T) => Promise<R>) {
  const errors: unknown[] = [];
  const results = await pool(items, size, (item) =>
    task(item).catch((error: unknown) => {
      errors.push(error);
      return null as R;
    }),
  );
  if (errors.length > 0) throw errors[0];
  return results;
}

/**
 * The installed packages, when it is right to use them. In a workspace they link back to the
 * code on disk, so an example would run that instead of the commit.
 */
async function sharedPackages(root: string): Promise<string | null> {
  const packages = await realpath(join(root, 'node_modules')).catch(() => null);
  if (!packages || existsSync(join(root, 'pnpm-workspace.yaml'))) return null;
  const manifest = await readFile(join(root, 'package.json'), 'utf8').catch(() => '');
  if (/"workspaces"\s*:/.test(manifest)) return null;
  const names = await readdir(packages);
  const scoped = names
    .filter((name) => name.startsWith('@'))
    .map(async (scope) =>
      (await readdir(join(packages, scope)).catch(() => [])).map((name) => join(scope, name)),
    );
  const all = [...names, ...(await Promise.all(scoped)).flat()];
  const places = await pool(all, 32, (name) =>
    realpath(join(packages, name)).catch(() => packages),
  );
  return places.every((place) => `${place}${sep}`.startsWith(`${packages}${sep}`))
    ? packages
    : null;
}
