import { randomBytes } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import {
  ROOT_ID,
  mainPoint,
  mustStay,
  outcomeOf,
  settlePoints,
  takeDraft,
  type ChangePoint,
  type Example,
  type MapDoc,
  type ModelList,
  type PartsDraft,
  type Review,
  type StreamEvent,
} from '@p32/core';
import { boxContext, contextMap, pointsContext } from '../ai/context.ts';
import { createCallReader } from '../ai/callReply.ts';
import type { Ask } from '../ai/answer.ts';
import { draftExamples } from '../ai/examples.ts';
import { draftParts } from '../ai/parts.ts';
import { draftPoints } from '../ai/points.ts';
import { SYSTEM } from '../ai/prompts.ts';
import { HttpError, bad } from '../errors.ts';
import { stampOf, type Project } from '../project.ts';
import { createReviewing, mustBeOpen, parse } from '../reviewing.ts';

const DEFAULT_MODEL = 'sonnet';

const Turn = z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2000) });
const CallBody = z.object({
  text: z.string().min(1).max(2000),
  history: z.array(Turn).max(40),
  boxId: z.string().optional(),
  reviewId: z.string().optional(),
  pointId: z.string().optional(),
  commands: z
    .array(z.object({ id: z.string(), title: z.string(), danger: z.boolean().optional() }))
    .max(200),
  model: z.string().optional(),
});

const DraftBody = z.object({ reviewId: z.string(), model: z.string().optional() });
const ExamplesBody = DraftBody.extend({ pointId: z.string().optional() });
const PartsBody = z.object({ model: z.string().optional() });

// Measured on 2026-12-24: sonnet says its first word after about 1.5 s, haiku after about 3 s.
const CALL_MODEL = 'sonnet';
// Earlier turns sent along with a new one.
const CALL_MEMORY = 8;

// Steps only the person may take, by their exact ids, in case the mark was forgotten.
const DANGER =
  /^(accept-point|needs-changes-point|engineer-point|finish-change|sign-off|run-examples|reopen|delete-.+)$/;

/** Ids are never used again, so a decision can never land on another point. */
const newId = (start: string): string => `${start}-${randomBytes(6).toString('hex')}`;

/** The id of the box an answer points at. It may have given a title or a path instead. */
export function findBox(map: MapDoc, wanted: unknown): string {
  if (typeof wanted !== 'string' || !wanted.trim()) return '';
  const name = wanted.trim().toLowerCase();
  const boxes = map.boxes;
  const hit =
    boxes.find((box) => box.id.toLowerCase() === name) ??
    boxes.find((box) => box.id.toLowerCase().replace(/^[a-z]+:/, '') === name) ??
    boxes.find((box) => box.title.toLowerCase() === name) ??
    boxes.find((box) => box.id.toLowerCase().endsWith(`/${name}`));
  return hit?.id ?? '';
}

export function aiRoutes(project: Project): Hono {
  const app = new Hono();
  const { worker } = project;
  const { load, note, update } = createReviewing(project);

  function model(asked: string | undefined): string {
    const id = asked || DEFAULT_MODEL;
    if (!worker.models().some((m) => m.id === id)) throw bad(`Unknown model: ${id}`);
    return id;
  }

  /** A worker failure as a message the person can act on. */
  async function whyFailed(error: unknown): Promise<string> {
    const { available, reason } = await project.workerCheck();
    return available ? (error as Error).message : (reason ?? 'The AI worker is not available.');
  }

  async function ask<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, await whyFailed(error));
    }
  }

  /** Asks for data with one model, until the person stops waiting. */
  const asker =
    (c: Context, chosen: string): Ask =>
    (system, prompt, schema) =>
      ask(async () => {
        const signal = c.req.raw.signal;
        return (await worker.run({ system, prompt, model: chosen, schema, signal })).data;
      });

  /** The review to draft for, on exactly the code of this moment. */
  async function open(id: string) {
    const target = await load(id);
    mustBeOpen(target);
    project.refresh();
    const found = await project.reviewChange(target);
    if (found.files.length === 0) throw bad('Nothing changed, so there is nothing to check.');
    return { target, found };
  }

  /** Saves a draft. No lock was held while the AI worked, so the code may be another by now. */
  const save = (id: string, version: string, work: (review: Review) => Promise<Review>) =>
    update(id, async (latest) => {
      mustBeOpen(latest);
      project.refresh();
      if ((await project.reviewChange(latest)).version !== version)
        throw new HttpError(409, 'The code changed while the AI read it. Try again.');
      return work(latest);
    });

  app.post('/ai/points', async (c) => {
    const body = parse(DraftBody, await c.req.json());
    const chosen = model(body.model);
    const { target, found } = await open(body.reviewId);
    const { files, version } = found;
    // The save below is refused when the code is another by then, so this fits what the AI read.
    const stamp = stampOf(found.fingerprints);
    const kept = takeDraft(target, files, [], () => '', stamp).points.filter(
      ({ by }) => by !== 'tool',
    );
    const drafts = await draftPoints(project, target, files, kept, asker(c, chosen));
    if (drafts.length === 0 && kept.length === 0)
      throw new HttpError(503, 'The AI gave no points for this change. Try again.');
    const state = await save(target.id, version, async (latest) => {
      const { replaced, gone, ...next } = takeDraft(latest, files, drafts, () => newId('p'), stamp);
      Object.assign(latest, next);
      if (gone.length > 0) latest.gone = [...(latest.gone ?? []), ...gone];
      for (const lost of replaced) await note(latest, { type: 'points', ...lost });
      return note(latest, {
        type: 'points',
        detail: `drafted by AI (${chosen}): ${drafts.length}`,
      });
    });
    return c.json(state);
  });

  app.post('/ai/examples', async (c) => {
    const body = parse(ExamplesBody, await c.req.json());
    const chosen = model(body.model);
    const { target, found } = await open(body.reviewId);
    if (!target.intent.trim()) throw bad('Write what you asked for first.');
    const points = found.points ?? [];
    if (points.length === 0) throw bad('Let the AI read the change first.');
    const only = points.find((point) => point.id === body.pointId);
    if (body.pointId && !only) throw bad('This point is not part of the change any more.');
    // For the whole change: the points that have no example yet. What is there stays.
    const has = (point: ChangePoint): boolean =>
      (target.examples ?? []).some((example) => example.pointId === point.id);
    const about = only ? [only] : points.filter((point) => point.by !== 'tool' && !has(point));
    if (about.length === 0) throw bad('Every point has examples already.');
    // Of one point, what gave no result is written again. A new draft never takes the rest.
    const stays = (example: Example, runs: Review['runs'] = []): boolean =>
      example.pointId !== only?.id ||
      mustStay(example, runs) ||
      outcomeOf(example, runs, found.version).result !== 'not tried';
    const { examples, leftOut } = await draftExamples(
      project,
      target,
      found.files,
      about,
      (target.examples ?? []).filter((example) => stays(example, target.runs)),
      () => newId('e'),
      asker(c, chosen),
    );
    if (examples.length === 0)
      throw only
        ? bad('The AI found no example that a run could settle for this point.')
        : new HttpError(503, 'The AI gave no examples for what you asked for. Try again.');
    const state = await save(target.id, found.version, async (latest) => {
      // Points may have been drafted again in the meantime.
      const now = settlePoints(latest.points ?? [], found.files);
      const known = new Set(now.map(({ id }) => id));
      const home = mainPoint(now)?.id ?? '';
      latest.examples = [
        ...(latest.examples ?? []).filter((example) => stays(example, latest.runs)),
        ...examples,
      ].map((item) => (known.has(item.pointId) ? item : { ...item, pointId: home }));
      const ids = new Set(latest.examples.map(({ id }) => id));
      latest.runs = (latest.runs ?? []).filter((run) => ids.has(run.exampleId));
      latest.leftOut = only ? [...new Set([...(latest.leftOut ?? []), ...leftOut])] : leftOut;
      return note(latest, {
        type: 'example',
        detail: [`drafted by AI (${chosen}): ${examples.length}`, ...leftOut].join('. '),
      });
    });
    return c.json(state);
  });

  app.post('/ai/parts', async (c) => {
    const body = parse(PartsBody, await c.req.json());
    const chosen = model(body.model);
    const answer: PartsDraft = {
      parts: await draftParts(project, asker(c, chosen)),
      model: chosen,
    };
    return c.json(answer);
  });

  app.get('/models', async (c) => {
    const check = await project.workerCheck();
    const body: ModelList = {
      models: worker.models(),
      defaultModel: DEFAULT_MODEL,
      available: check.available,
      ...(check.reason ? { reason: check.reason } : {}),
    };
    return c.json(body);
  });

  app.post('/ai/call', async (c) => {
    const body = parse(CallBody, await c.req.json());
    const chosen = model(body.model || CALL_MODEL);
    const about = body.reviewId ? await load(body.reviewId) : null;
    const context = [
      await boxContext(project, body.boxId || ROOT_ID, about),
      about ? await pointsContext(project, about, body.pointId) : '',
    ].join('\n\n');
    const map = await contextMap(project, about);
    const talk = [...body.history.slice(-CALL_MEMORY), { role: 'user' as const, text: body.text }]
      .map((turn) => `${turn.role === 'user' ? 'Person' : 'You'}: ${turn.text}`)
      .join('\n');
    const commands = body.commands.map((command) => `- ${command.id}: ${command.title}`);
    const prompt = `${context}\n\n## What the screen can do\n${commands.join('\n') || '(nothing)'}\n\n## The call so far\n${talk}\n\nAnswer the person's last line.`;
    const offered = new Set(
      body.commands.filter(({ id, danger }) => !danger && !DANGER.test(id)).map(({ id }) => id),
    );
    return streamSSE(c, async (stream) => {
      const send = (event: StreamEvent) => stream.writeSSE({ data: JSON.stringify(event) });
      const stop = new AbortController();
      stream.onAbort(() => stop.abort());
      // Pieces are written in order, one after the other.
      let queue: Promise<unknown> = Promise.resolve();
      const reader = createCallReader((text) => {
        queue = queue.then(() => send({ type: 'text', text }));
      });
      try {
        await worker.run(
          { system: SYSTEM.call, prompt, model: chosen, signal: stop.signal },
          reader.push,
        );
        const action = reader.end();
        await queue;
        await send({
          type: 'action',
          // The answer may only pick from what it was offered, and never a step that is the person's.
          commandId: offered.has(action.commandId) ? action.commandId : '',
          boxId: findBox(map, action.boxId),
        });
        await send({ type: 'done' });
      } catch (error) {
        if (stop.signal.aborted) return;
        await send({ type: 'error', message: await whyFailed(error) });
      }
    });
  });

  return app;
}
