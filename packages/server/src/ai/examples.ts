import {
  ValueSchema,
  kindOf,
  outcomeOf,
  type ChangePoint,
  type Example,
  type FileChange,
  type Review,
  type Run,
  type Value,
} from '@p32/core';
import { z } from 'zod';
import type { Project } from '../project.ts';
import { itemsOf, line, ownWords, type Ask } from './answer.ts';
import { changeText, codeAround } from './context.ts';
import { BLIND_SCHEMA, SYSTEM, examplesSchema } from './prompts.ts';

const MAX_EXAMPLES = 8;
const MAX_SCRIPT = 20_000;

const DraftItem = z.object({
  sentence: z.string(),
  case: z.enum(['once', 'again', 'none', 'other', 'before']),
  given: z.string().min(1),
  measure: z.string(),
  expected: ValueSchema,
  sameAsBefore: z.boolean(),
  script: z.string().min(1).max(MAX_SCRIPT),
  pointId: z.string(),
});
type DraftItem = z.infer<typeof DraftItem>;
const BlindItem = z.object({ id: z.string(), expected: ValueSchema });

/** What the examples are filed under. An asked point first, so nothing is lost. */
export const mainPoint = (points: ChangePoint[]): ChangePoint | undefined =>
  points.find((point) => kindOf(point) === 'asked') ?? points[0];

/** What a new draft may not take away: what the person set, and what ever failed. */
export const mustStay = (example: Example, runs: Run[] = []): boolean =>
  example.by === 'person' ||
  runs.some(
    ({ exampleId, version }) =>
      exampleId === example.id && outcomeOf(example, runs, version).result === 'failed',
  );

/**
 * Worked cases for a change, each with a script that gives one value. Nothing is run here.
 * `kept` are the examples that stay. `dropped` counts the ones about something nobody asked for,
 * `unclear` the ones whose script could pass an error off as a value.
 */
export async function draftExamples(
  project: Project,
  review: Review,
  files: FileChange[],
  points: ChangePoint[],
  kept: Example[],
  newId: () => string,
  ask: Ask,
): Promise<{ examples: Example[]; dropped: number; unclear: number }> {
  // Short names, so the AI can copy them. The worries stay out: a checker looks for itself.
  const ids = new Map(points.map((point, i) => [`p${i + 1}`, point]));
  const wishes = sentencesOf(review.intent);
  const prompt = [
    `# What the person asked for, sentence by sentence\n${wishes.map((text) => `- ${text}`).join('\n')}`,
    ...(kept.length > 0
      ? [
          `# Examples that are there already, do not write them again\n${kept.map(({ given }) => `- ${given}`).join('\n')}`,
        ]
      : []),
    `# The change\n${(await changeText(project, review, files)).text}`,
    await codeAround(project, review, files),
    // Last, and marked: placed first, the AI took these for the wish and checked them instead.
    `# Points, only for pointId\nThese say what the code does now. They are not what the person asked for, and they can be wrong.\n${[...ids].map(([id, { text }]) => `- ${id}: ${text}`).join('\n')}`,
  ].join('\n\n');
  const answer = await ask(SYSTEM.examples, prompt, examplesSchema(wishes));
  const all = itemsOf(answer, 'examples', DraftItem);
  const asked = all.filter(({ sentence }) => isIn(review.intent, sentence));
  const usable = asked.filter(canBeJudged);
  const drafts = usable.slice(0, MAX_EXAMPLES);
  const right = await askBlind(review.intent, drafts, ask);

  const at = new Date().toISOString();
  const examples = drafts.map((item, i): Example => {
    const blind = right.get(i);
    return {
      ...item,
      id: newId(),
      pointId: (ids.get(item.pointId) ?? mainPoint(points))?.id ?? '',
      sentence: line(item.sentence),
      given: ownWords(item.given),
      measure: ownWords(item.measure),
      ...(blind !== undefined && { blind }),
      by: 'ai',
      at,
    };
  });
  return {
    examples,
    dropped: all.length - asked.length,
    unclear: asked.length - usable.length,
  };
}

/** The sentences and lines a person wrote, each once. */
const sentencesOf = (intent: string): string[] => [
  ...new Set(
    intent
      .split(/(?<=[.!?])\s+|\s*\n\s*/)
      .map((text) => text.trim())
      .filter(Boolean),
  ),
];

/** True when an error could end up looking like a value. Then nobody knows what was measured. */
export const hidesErrors = (script: string): boolean =>
  /\b(try|catch|then)\b|\bPromise\s*\.\s*(any|race|allSettled)\b/.test(script);

/** What an attempt gives holds the words of an error, so only the old code can say if it is right. */
const canBeJudged = ({ script, sameAsBefore }: DraftItem): boolean =>
  !hidesErrors(script) && (sameAsBefore || !/\battempt\b/.test(script));

const words = (text: string): string =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');

/** True when the person really wrote this. Spaces, quotes and full stops may differ. */
const isIn = (intent: string, sentence: string): boolean =>
  words(sentence) !== '' && ` ${words(intent)} `.includes(` ${words(sentence)} `);

/** What is right, from a second AI that sees the wish and the cases, but no code and no answer. */
async function askBlind(
  intent: string,
  drafts: DraftItem[],
  ask: Ask,
): Promise<Map<number, Value>> {
  const cases = [...drafts.entries()].filter(([, item]) => !item.sameAsBefore);
  if (cases.length === 0) return new Map();
  const listed = cases.map(
    ([i, { given, measure, expected }]) =>
      `- c${i + 1}: ${line(given)} Measured: ${line(measure)}. Answer with a ${typeof expected}.`,
  );
  const prompt = `# What the person asked for\n${intent}\n\n# Cases\n${listed.join('\n')}`;
  const answers = itemsOf(await ask(SYSTEM.blind, prompt, BLIND_SCHEMA), 'answers', BlindItem);
  return new Map(
    cases.map(([i, { expected }]) => {
      const said = answers.find(({ id }) => id === `c${i + 1}`)?.expected ?? null;
      return [i, sameKind(said, expected)];
    }),
  );
}

/** "300" and 300, or "Refused" and "refused", are one answer and not two. */
function sameKind(said: Value, expected: Value): Value {
  return said !== null && words(String(said)) === words(String(expected)) ? expected : said;
}
