import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import {
  ROOT_ID,
  filesUnder,
  indexMap,
  viewAt,
  type DescribeResult,
  type DriftFinding,
  type DriftResult,
  type ExplainResult,
  type FileChange,
  type MakeResult,
  type MapDoc,
  type ModelList,
  type Review,
  type StreamEvent,
} from '@p32/core';
import { boxContext, changeText, contextMap } from '../ai/context.ts';
import { createCallReader } from '../ai/callReply.ts';
import { DESCRIBE_SCHEMA, DRIFT_SCHEMA, SYSTEM } from '../ai/prompts.ts';
import { HttpError, bad, missing } from '../errors.ts';
import type { Project } from '../project.ts';
import { pool } from '../project.ts';
import { hash, isSafeId } from '../store.ts';

const DEFAULT_MODEL = 'sonnet';
// Changed lines per drift request. Bigger changes are checked in several passes.
const DRIFT_LINES = 1500;

const Common = {
  ref: z.string().optional(),
  reviewId: z.string().optional(),
  model: z.string().optional(),
};
const ExplainBody = z.object({
  boxId: z.string(),
  mode: z.enum(['explain', 'challenge']),
  fresh: z.boolean().optional(),
  ...Common,
});
const ChatBody = z.object({
  boxId: z.string(),
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string() })).min(1),
  ...Common,
});
const DriftBody = z.object({
  reviewId: z.string(),
  model: z.string().optional(),
  fresh: z.boolean().optional(),
});
const MakeBody = z.object({
  boxId: z.string(),
  kind: z.enum(['doc', 'slides', 'task']),
  ref: z.string().optional(),
  model: z.string().optional(),
});

const BriefBody = z.object({
  reviewId: z.string(),
  model: z.string().optional(),
  fresh: z.boolean().optional(),
  saved: z.boolean().optional(),
});

const Turn = z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2000) });
const CallBody = z.object({
  text: z.string().min(1).max(2000),
  history: z.array(Turn).max(40),
  boxId: z.string().optional(),
  reviewId: z.string().optional(),
  commands: z
    .array(z.object({ id: z.string(), title: z.string(), danger: z.boolean().optional() }))
    .max(200),
  model: z.string().optional(),
});

const DescribeBody = z.object({ viewId: z.string(), model: z.string().optional() });
// Files named per box when the map is described.
const DESCRIBE_FILES = 14;

// Measured on 2026-12-24: sonnet says its first word after about 1.5 s, haiku after about 3 s.
const CALL_MODEL = 'sonnet';
// Earlier turns sent along with a new one.
const CALL_MEMORY = 8;

// Steps only the person may take. The name is checked too, in case the mark was forgotten.
const DANGER = /approve|reject|reopen|delete|remove/i;

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw bad('Bad request.');
  return result.data;
}

/** Splits changed files into groups small enough for one request each. */
export function batches(files: FileChange[], limit = DRIFT_LINES): FileChange[][] {
  const out: FileChange[][] = [];
  let current: FileChange[] = [];
  let size = 0;
  for (const file of files) {
    const lines = file.additions + file.deletions + 1;
    if (current.length > 0 && size + lines > limit) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(file);
    size += lines;
  }
  if (current.length > 0) out.push(current);
  return out;
}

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
  const { store, worker } = project;

  function model(asked: string | undefined): string {
    const id = asked || DEFAULT_MODEL;
    if (!worker.models().some((m) => m.id === id)) throw bad(`Unknown model: ${id}`);
    return id;
  }

  async function review(id: string | undefined): Promise<Review | null> {
    if (!id) return null;
    const found = isSafeId(id) ? await store.readReview(id) : null;
    if (!found) throw missing('This review does not exist.');
    return found;
  }

  /** Turns a worker failure into a message the person can act on. */
  async function ask<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      const check = await project.workerCheck();
      throw new HttpError(
        503,
        check.available
          ? (error as Error).message
          : (check.reason ?? 'The AI worker is not available.'),
      );
    }
  }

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

  app.post('/ai/explain', async (c) => {
    const body = parse(ExplainBody, await c.req.json());
    const chosen = model(body.model);
    const system = SYSTEM[body.mode];
    const prompt = await boxContext(project, body.boxId, body.ref, await review(body.reviewId));
    // Same box, same code, same question, same model: same saved answer.
    const key = hash(`${chosen}\n${system}\n${prompt}`);
    const saved = body.fresh ? null : await store.cached<ExplainResult>('explain', key);
    if (saved) return c.json({ ...saved, cached: true });
    const result = await ask(() =>
      worker.run({ system, prompt, model: chosen, signal: c.req.raw.signal }),
    );
    const answer: ExplainResult = { markdown: result.text, model: result.model, cached: false };
    await store.cache('explain', key, answer);
    return c.json(answer);
  });

  app.post('/ai/chat', async (c) => {
    const body = parse(ChatBody, await c.req.json());
    const chosen = model(body.model);
    if (body.messages.at(-1)?.role !== 'user')
      throw bad('The last message must be from the person.');
    const context = await boxContext(project, body.boxId, body.ref, await review(body.reviewId));
    const talk = body.messages
      .map((m) => `${m.role === 'user' ? 'Person' : 'You'}: ${m.text}`)
      .join('\n\n');
    const prompt = `${context}\n\n## Conversation so far\n${talk}\n\nAnswer the person's last message.`;

    return streamSSE(c, async (stream) => {
      const send = (event: StreamEvent) => stream.writeSSE({ data: JSON.stringify(event) });
      const stop = new AbortController();
      stream.onAbort(() => stop.abort());
      // Pieces are written in order, one after the other.
      let queue: Promise<unknown> = Promise.resolve();
      try {
        await worker.run(
          { system: SYSTEM.chat, prompt, model: chosen, signal: stop.signal },
          (text) => {
            queue = queue.then(() => send({ type: 'text', text }));
          },
        );
        await queue;
        await send({ type: 'done' });
      } catch (error) {
        if (stop.signal.aborted) return;
        const check = await project.workerCheck();
        await send({
          type: 'error',
          message: check.available
            ? (error as Error).message
            : (check.reason ?? 'The AI worker is not available.'),
        });
      }
    });
  });

  app.post('/ai/drift', async (c) => {
    const body = parse(DriftBody, await c.req.json());
    const chosen = model(body.model);
    const target = await review(body.reviewId);
    if (!target) throw bad('A review is needed.');
    if (!target.intent)
      throw bad('Write the intent of this change first. Drift is measured against it.');
    const { files } = await project.reviewDiff(target);
    if (files.length === 0) throw bad('Nothing changed, so there is nothing to check.');

    const prompts = await pool(batches(files), 4, async (batch) => {
      const change = await changeText(project, target, batch);
      return `# Intent of the change\n${target.intent}\n\n# The change\n${change}`;
    });
    const key = hash(`${chosen}\n${SYSTEM.drift}\n${prompts.join('\n')}`);
    const saved = body.fresh ? null : await store.cached<DriftResult>('drift', key);
    if (saved) return c.json({ ...saved, cached: true });

    const answers = await ask(() =>
      pool(prompts, 2, async (prompt) => {
        const result = await worker.run({
          system: SYSTEM.drift,
          prompt,
          model: chosen,
          schema: DRIFT_SCHEMA,
          signal: c.req.raw.signal,
        });
        return result.data as { summary: string; findings: DriftFinding[] };
      }),
    );
    // Every changed file gets a finding, even when the model skipped it.
    const found = new Map(answers.flatMap((a) => a.findings).map((f) => [f.path, f]));
    const findings: DriftFinding[] = files.map(
      (file) =>
        found.get(file.path) ?? {
          path: file.path,
          fit: 'unclear',
          why: 'The AI gave no answer for this file.',
          question: 'Does this change belong here?',
        },
    );
    const result: DriftResult = {
      summary: answers.map((a) => a.summary).join(' '),
      findings,
      model: chosen,
      cached: false,
    };
    await store.cache('drift', key, result);
    // The check took a while. Load the review again so nothing saved meanwhile is lost.
    const by = (await project.info()).user;
    await store.lock(`review:${target.id}`, async () => {
      const latest = await store.readReview(target.id);
      if (!latest || latest.approval) return;
      latest.log.push({ at: new Date().toISOString(), by, type: 'ai', detail: 'drift check' });
      await project.saveReview(latest);
    });
    return c.json(result);
  });

  app.post('/ai/brief', async (c) => {
    const body = parse(BriefBody, await c.req.json());
    const chosen = model(body.model);
    const target = await review(body.reviewId);
    if (!target) throw bad('A review is needed.');
    const { files } = await project.reviewDiff(target);
    if (files.length === 0) throw bad('Nothing changed, so there is nothing to explain.');
    // One request must stay small. For a big change the guide is built from its first part.
    const [first = [], ...rest] = batches(files);
    const list = files.map((f) => `- ${f.path} (${f.status} +${f.additions} -${f.deletions})`);
    const prompt = [
      `# Intent of the change\n${target.intent || '(none given)'}`,
      `# All changed files\n${list.join('\n')}`,
      `# The change${rest.length > 0 ? ' (first part only)' : ''}\n${await changeText(project, target, first)}`,
    ].join('\n\n');
    const key = hash(`${chosen}\n${SYSTEM.brief}\n${prompt}`);
    const saved = body.fresh ? null : await store.cached<ExplainResult>('brief', key);
    if (saved) return c.json({ ...saved, cached: true });
    if (body.saved) return c.json(null);
    const result = await ask(() =>
      worker.run({ system: SYSTEM.brief, prompt, model: chosen, signal: c.req.raw.signal }),
    );
    const answer: ExplainResult = { markdown: result.text, model: result.model, cached: false };
    await store.cache('brief', key, answer);
    return c.json(answer);
  });

  app.post('/ai/call', async (c) => {
    const body = parse(CallBody, await c.req.json());
    const chosen = model(body.model || CALL_MODEL);
    const about = await review(body.reviewId);
    const context = await boxContext(project, body.boxId || ROOT_ID, undefined, about);
    const map = await contextMap(project, undefined, about);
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
        const check = await project.workerCheck();
        await send({
          type: 'error',
          message: check.available
            ? (error as Error).message
            : (check.reason ?? 'The AI worker is not available.'),
        });
      }
    });
  });

  app.post('/ai/describe', async (c) => {
    const body = parse(DescribeBody, await c.req.json());
    const chosen = model(body.model);
    const map = await project.mapAt();
    const index = indexMap(map);
    if (!index.byId.has(body.viewId)) throw missing('This box does not exist.');
    const view = viewAt(map, body.viewId);
    if (view.boxes.length === 0) throw bad('There are no boxes here to describe.');
    const title = new Map(view.boxes.map((box) => [box.id, box.title]));
    const parts = view.boxes.map((box) => {
      const files = box.kind === 'file' ? [box] : filesUnder(index, box.id);
      const listed = files.slice(0, DESCRIBE_FILES).map((file) => {
        const symbols = (file.symbols ?? [])
          .filter((symbol) => symbol.exported)
          .slice(0, 8)
          .map((symbol) => symbol.name);
        return `  - ${file.path}${symbols.length ? `: ${symbols.join(', ')}` : ''}`;
      });
      const more =
        files.length > listed.length ? [`  - and ${files.length - listed.length} more`] : [];
      const uses = view.lines
        .filter((line) => line.kind === 'import' && line.from === box.id)
        .map((line) => title.get(line.to));
      return [
        `## ${box.id}`,
        `Title: ${box.title}. ${box.fileCount} files, ${box.lineCount} lines.`,
        uses.length ? `Uses: ${uses.join(', ')}` : '',
        ...listed,
        ...more,
      ]
        .filter(Boolean)
        .join('\n');
    });
    const result = await ask(() =>
      worker.run({
        system: SYSTEM.describe,
        prompt: `# Boxes to label\n\n${parts.join('\n\n')}`,
        model: chosen,
        schema: DESCRIBE_SCHEMA,
        signal: c.req.raw.signal,
      }),
    );
    const data = (result.data ?? {}) as { boxes?: { id?: unknown; summary?: unknown }[] };
    const summaries: Record<string, string> = {};
    for (const item of data.boxes ?? []) {
      // Only boxes that were asked about, and only short plain text.
      if (typeof item.id !== 'string' || typeof item.summary !== 'string') continue;
      const text = item.summary.replace(/\s+/g, ' ').trim().slice(0, 120);
      if (title.has(item.id) && text) summaries[item.id] = text;
    }
    const answer: DescribeResult = { summaries, model: result.model };
    return c.json(answer);
  });

  app.post('/ai/make', async (c) => {
    const body = parse(MakeBody, await c.req.json());
    const chosen = model(body.model);
    const prompt = await boxContext(project, body.boxId, body.ref, null);
    const result = await ask(() =>
      worker.run({
        system: SYSTEM.make[body.kind],
        prompt,
        model: chosen,
        signal: c.req.raw.signal,
      }),
    );
    const slug =
      body.boxId
        .replace(/^[a-z]+:/, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'project';
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const savedTo = await store.saveArtifact(`${slug}-${body.kind}-${stamp}`, result.text);
    const answer: MakeResult = { markdown: result.text, savedTo, model: result.model };
    return c.json(answer);
  });

  return app;
}
