import {
  ValueSchema,
  counted,
  mainPoint,
  named,
  type ChangePoint,
  type Example,
  type FileChange,
  type Review,
  type Value,
} from '@p32/core';
import { z } from 'zod';
import type { Project } from '../project.ts';
import { isIn, itemsOf, line, ownWords, sameWords, type Ask } from './answer.ts';
import { changeText, codeAround } from './context.ts';
import { BLIND_SCHEMA, SYSTEM, examplesSchema } from './prompts.ts';

// A longer script is not run. The person is told.
const MAX_SCRIPT = 20_000;

const OWN_CASES = ['once', 'again', 'none', 'other', 'limit', 'before'] as const;

const DraftItem = z.object({
  sentence: z.string(),
  case: z.enum([...OWN_CASES, 'doubt']),
  given: z.string().min(1),
  measure: z.string(),
  expected: ValueSchema,
  sameAsBefore: z.boolean(),
  script: z.string().min(1),
  pointId: z.string(),
});
type DraftItem = z.infer<typeof DraftItem>;
const BlindItem = z.object({ id: z.string(), expected: ValueSchema });

/**
 * Worked cases for a change, each with a script that gives one value. Nothing is run here.
 * Two readers write them. The checker reads the change for itself and never sees a worry. A second
 * one writes an example for each worry that a run can settle.
 * `about` are the points to write for, and `kept` the examples that stay.
 * `leftOut` says what was dropped or not read, one sentence each.
 */
export async function draftExamples(
  project: Project,
  review: Review,
  files: FileChange[],
  about: ChangePoint[],
  kept: Example[],
  newId: () => string,
  ask: Ask,
): Promise<{ examples: Example[]; leftOut: string[] }> {
  // Short names, so the AI can copy them.
  const ids = about.map((point, i): [string, ChangePoint] => [`p${i + 1}`, point]);
  const theirs = new Set(about.flatMap((point) => point.files));
  const read = files.filter((file) => theirs.has(file.path));
  const wishes = sentencesOf(review.intent);
  const change = await changeText(project, review, read);
  const shared = [
    `# What the person asked for, sentence by sentence\n${wishes.map((text) => `- ${text}`).join('\n')}`,
    ...(kept.length > 0
      ? [
          `# Examples that are there already, do not write them again\n${kept.map(({ given }) => `- ${given}`).join('\n')}`,
        ]
      : []),
    `# The change\n${change.text}`,
    await codeAround(project, review, read),
  ];
  const doubts = ids.filter(([, point]) => point.worry);
  const [own, tries] = await Promise.all([
    ask(
      SYSTEM.examples,
      [
        ...shared,
        // Last, and marked: placed first, the AI took these for the wish and checked them instead.
        `# Points, only for pointId\nThese say what the code does now. They are not what the person asked for, and they can be wrong.\n${ids.map(([id, { text }]) => `- ${id}: ${text}`).join('\n')}`,
      ].join('\n\n'),
      examplesSchema(wishes, [...OWN_CASES]),
    ),
    doubts.length > 0
      ? ask(
          SYSTEM.doubts,
          [
            ...shared,
            `# Doubts, each about one point\n${doubts.map(([id, { text, worry }]) => `- ${id}: ${text} Doubt: ${worry}`).join('\n')}`,
          ].join('\n\n'),
          examplesSchema(wishes, ['doubt']),
        )
      : null,
  ]);
  const all = [
    ...itemsOf(own, 'examples', DraftItem).filter((item) => item.case !== 'doubt'),
    ...itemsOf(tries, 'examples', DraftItem).map((item) => ({ ...item, case: 'doubt' as const })),
  ];
  const asked = all.filter(({ sentence }) => isIn(review.intent, sentence));
  const clear = asked.filter(canBeJudged);
  const short = clear.filter(({ script }) => script.length <= MAX_SCRIPT);
  const drafts = short.filter(
    (item, i) =>
      !kept.some(({ given }) => sameWords(given, item.given)) &&
      !short.slice(0, i).some(({ given }) => sameWords(given, item.given)),
  );
  const right = await askBlind(review.intent, drafts, ask);

  const at = new Date().toISOString();
  const examples = drafts.map((item, i): Example => {
    const blind = right.get(i);
    return {
      ...item,
      id: newId(),
      pointId: (new Map(ids).get(item.pointId) ?? mainPoint(about))?.id ?? '',
      sentence: line(item.sentence),
      given: ownWords(item.given),
      measure: ownWords(item.measure),
      ...(blind !== undefined && { blind }),
      by: 'ai',
      at,
    };
  });
  const out = (n: number, why: string): string[] =>
    n > 0 ? [`${counted(n, 'example was', 'examples were')} left out: ${why}`] : [];
  return {
    examples,
    leftOut: [
      ...out(all.length - asked.length, 'not about a sentence you wrote.'),
      ...out(asked.length - clear.length, 'the script could take an error for a result.'),
      ...out(clear.length - short.length, 'the script was too long to run.'),
      ...(change.partly.length > 0
        ? [
            `The AI saw only a part of these files when it wrote the examples: ${named(change.partly)}.`,
          ]
        : []),
    ],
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
  return said !== null && sameWords(String(said), String(expected)) ? expected : said;
}
