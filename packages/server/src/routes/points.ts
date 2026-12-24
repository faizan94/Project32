import { Hono } from 'hono';
import { z } from 'zod';
import {
  PointVerdictSchema,
  ValueSchema,
  hasTwoAnswers,
  named,
  ownValue,
  pointText,
  type ChangePoint,
  type Review,
} from '@p32/core';
import { HttpError, bad, missing } from '../errors.ts';
import { needsCode, type Project, type ReviewChange } from '../project.ts';
import { createReviewing, mustBeOpen, now, parse } from '../reviewing.ts';

const EditBody = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Write what this point says.')
    .max(2000, 'This text is too long. 2,000 characters at most.')
    .optional(),
  label: z.enum(['asked', 'extra']).nullable().optional(),
});
const DecisionBody = z.object({
  verdict: PointVerdictSchema.nullable(),
  note: z.string().trim().max(20_000, 'This note is too long. 20,000 characters at most.'),
  evidence: z.string().optional(),
});
const ExampleBody = z.object({
  expected: ValueSchema.refine(
    (value) => typeof value !== 'string' || value.length <= 2000,
    'This value is too long. 2,000 characters at most.',
  ),
});

const conflict = (message: string): HttpError => new HttpError(409, message);

/** Refuses an accept of something the person cannot have seen. */
function checkAccept(review: Review, found: ReviewChange, point: ChangePoint, note: string): void {
  const blocked = point.files.find((path) => Object.hasOwn(found.blocked, path));
  if (blocked) throw conflict(`${blocked} cannot be accepted. ${found.blocked[blocked]}`);

  const unseen = needsCode(point).filter(
    (path) =>
      ownValue(review.served?.files ?? {}, path) !== (ownValue(found.fingerprints, path) ?? ''),
  );
  if (unseen.length > 0) throw conflict(`Look at the code of these files first: ${named(unseen)}.`);

  const examples = (review.examples ?? []).filter((example) => example.pointId === point.id);
  const failed = examples.some(({ id }) => ownValue(found.outcomes, id)?.result === 'failed');
  if (note) return;
  if (failed) throw bad('An example failed. Write why you accept this.');
  if (examples.some(hasTwoAnswers))
    throw bad('The AI gave two answers for what is right. Pick one, or write why you accept this.');
}

/** The points of a change and the decisions on them. */
export function pointRoutes(project: Project): Hono {
  const app = new Hono();
  const { load, note, change, serve } = createReviewing(project);

  app.post(
    '/reviews/:id/points',
    change(async (review) => {
      mustBeOpen(review);
      if (review.points) return review;
      review.points = [];
      return note(review, { type: 'points', detail: 'started without AI' });
    }),
  );

  app.get('/reviews/:id/points/:pointId', async (c) => {
    const review = await load(c.req.param('id'));
    const evidence = await project.pointEvidence(review, c.req.param('pointId'));
    if (!evidence) throw missing('This point is not part of the change any more.');
    await serve(review, 'points', evidence.point.id, evidence.evidence);
    return c.json(evidence);
  });

  app.patch(
    '/reviews/:id/points/:pointId',
    change(async (review, c) => {
      mustBeOpen(review);
      const { text, label } = parse(EditBody, await c.req.json());
      const point = review.points?.find(({ id }) => id === c.req.param('pointId'));
      if (!point || point.by === 'tool')
        throw missing('This point does not exist, or the tool writes it itself.');
      if (text !== undefined && text !== point.text) {
        await note(review, {
          type: 'points',
          target: point.id,
          detail: `"${point.text}" is now "${text}"`,
        });
        point.text = text;
        point.by = 'person';
      }
      if (label === null && point.label) {
        delete point.label;
        await note(review, { type: 'label', target: point.id, detail: 'taken away' });
      } else if (label && label !== point.label?.kind) {
        point.label = { kind: label, by: await project.user(), at: now() };
        await note(review, { type: 'label', target: point.id, detail: label });
      }
      return review;
    }),
  );

  app.put(
    '/reviews/:id/points/:pointId/decision',
    change(async (review, c) => {
      mustBeOpen(review);
      const body = parse(DecisionBody, await c.req.json());
      const id = c.req.param('pointId') ?? '';
      // A decision must be checked against the code as it is right now.
      project.refresh();
      const found = await project.reviewChange(review);
      const point = found.points?.find((item) => item.id === id);
      if (!review.points || !point) throw missing('This point is not part of the change any more.');
      // The tool's own points are made on every read. They are saved once there is a decision.
      const saved = review.points.find((item) => item.id === id);

      if (body.verdict === null) {
        if (!saved?.decision) return review;
        delete saved.decision;
        return note(review, { type: 'decision', target: id, detail: 'taken back' });
      }
      const current = found.evidence[id];
      const served = ownValue(review.served?.points ?? {}, id);
      if (!served) throw conflict('Look at this point first, then decide.');
      if (!body.evidence || body.evidence !== served || body.evidence !== current)
        throw conflict(
          'The code, a result or what you wanted changed since you looked. Look again, then decide.',
        );
      if (body.verdict === 'accepted') checkAccept(review, found, point, body.note);

      const decision = {
        verdict: body.verdict,
        note: body.note,
        by: await project.user(),
        at: now(),
        evidence: body.evidence,
      };
      if (saved) saved.decision = decision;
      else review.points.push({ ...point, decision });
      return note(review, {
        type: 'decision',
        target: id,
        detail: `${body.verdict}: ${pointText(point)}${body.note ? ` Note: ${body.note}` : ''}`,
      });
    }),
  );

  app.patch(
    '/reviews/:id/examples/:exampleId',
    change(async (review, c) => {
      mustBeOpen(review);
      const { expected } = parse(ExampleBody, await c.req.json());
      const example = review.examples?.find(({ id }) => id === c.req.param('exampleId'));
      if (!example) throw missing('This example does not exist any more.');
      const before = example.sameAsBefore ? 'the same as before' : JSON.stringify(example.expected);
      Object.assign(example, { expected, sameAsBefore: false, by: 'person', at: now() });
      return note(review, {
        type: 'example',
        target: example.id,
        detail: `right is ${JSON.stringify(expected)}, it was ${before}`,
      });
    }),
  );

  return app;
}
