import { z } from 'zod';
import { byPath, ownValue } from './by-path.ts';
import type { FileChange } from './change.ts';
import { isTest } from './order.ts';
import { counted, valueText } from './words.ts';
import { partOf, type Part } from './parts.ts';

/** What a script gives back, and what a person or the AI says is right. */
export const ValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type Value = z.infer<typeof ValueSchema>;

/**
 * asked: carries out what the person asked for. extra: nobody asked for it.
 * check: an existing check was changed or deleted. rest: files no other point speaks about.
 * The tool makes `check` and `rest` itself, under those ids.
 */
export const PointKindSchema = z.enum(['asked', 'extra', 'check', 'rest']);
export type PointKind = z.infer<typeof PointKindSchema>;

export const PointVerdictSchema = z.enum(['accepted', 'sent back', 'engineer']);
export type PointVerdict = z.infer<typeof PointVerdictSchema>;

/** Only the person makes one. It stops counting when `evidence` is not the current one. */
export const DecisionSchema = z.object({
  verdict: PointVerdictSchema,
  note: z.string(),
  by: z.string(),
  at: z.string(),
  /** Hash of the files and results the person was shown. */
  evidence: z.string(),
  /** The same in three hashes, so the screen can say what changed when it no longer counts. */
  seen: z.object({ code: z.string(), examples: z.string(), request: z.string() }).optional(),
});
export type Decision = z.infer<typeof DecisionSchema>;
export type EvidencePart = keyof NonNullable<Decision['seen']>;

/** One behaviour sentence about a change. */
export const ChangePointSchema = z.object({
  id: z.string(),
  text: z.string(),
  kind: PointKindSchema,
  files: z.array(z.string()),
  /** What the AI thinks may be wrong. A guess. Empty when there is none. */
  worry: z.string(),
  /**
   * The worry, if true, breaks what was asked or costs money, privacy or data. A guess of the AI.
   * On the `check` point it is a fact: a check was deleted or changed.
   */
  serious: z.boolean().optional(),
  /** The sentence of the intent the worry would break, word for word. */
  breaks: z.string().optional(),
  /** Files the AI got only a part of. */
  partlyRead: z.array(z.string()).optional(),
  by: z.enum(['ai', 'tool', 'person']),
  /** Hash of its files as they were when the AI wrote the sentence. Another one now: out of date. */
  writtenFor: z.string().optional(),
  /** The decided point this one took the place of, when the AI read the change again. */
  was: z.object({ text: z.string(), decision: DecisionSchema }).optional(),
  /** The person's own word for the kind. It wins over `kind`. A new draft never changes it. */
  label: z.object({ kind: z.enum(['asked', 'extra']), by: z.string(), at: z.string() }).optional(),
  decision: DecisionSchema.optional(),
});
export type ChangePoint = z.infer<typeof ChangePointSchema>;

/** One worked case with real values. The script returns a value. It never says if that is right. */
export const ExampleSchema = z.object({
  id: z.string(),
  pointId: z.string(),
  /** The sentence of the intent it comes from, word for word. */
  sentence: z.string(),
  /** doubt: written to try a worry of the AI. The others come from the checker's own reading. */
  case: z.enum(['once', 'again', 'none', 'other', 'limit', 'before', 'doubt']),
  given: z.string(),
  /** What is measured, with its unit. */
  measure: z.string(),
  /** Not used when sameAsBefore is true. Then the old code says what is right. */
  expected: ValueSchema,
  sameAsBefore: z.boolean(),
  /** What a second AI call said is right without seeing code. null: it could not tell. */
  blind: ValueSchema.optional(),
  script: z.string(),
  /** Who set `expected`. */
  by: z.enum(['ai', 'person']),
  at: z.string(),
  /** The first answer to what is right, kept once the person set another. They can go back to it. */
  was: z
    .object({ expected: ValueSchema, sameAsBefore: z.boolean(), by: z.enum(['ai', 'person']) })
    .optional(),
});
export type Example = z.infer<typeof ExampleSchema>;

/** One run of one example. Written by the server from the runner's answer, by nothing else. */
export const RunSchema = z.object({
  exampleId: z.string(),
  side: z.enum(['base', 'head']),
  /** ReviewState.version at that moment. A run of another version does not count. */
  version: z.string(),
  /** The commit, or WORKTREE. */
  sha: z.string(),
  at: z.string(),
  ms: z.number(),
  /** What the script gave back. Missing when it did not get that far. */
  actual: ValueSchema.optional(),
  /** Why there is no value: a crash, a time limit, a missing file. */
  problem: z.string().optional(),
  /** What the code printed, cut to 4,000 characters. */
  output: z.string(),
});
export type Run = z.infer<typeof RunSchema>;

/** What the server sent out in this review: fingerprint by file, evidence hash by point id. */
export const ServedSchema = z.object({ files: byPath(z.string()), points: byPath(z.string()) });
export type Served = z.infer<typeof ServedSchema>;

/** Computed on every read, never stored, so nothing and nobody can set it. */
export interface Outcome {
  result: 'passed' | 'failed' | 'not tried';
  /** One sentence. Empty when passed. */
  why: string;
  /** The value that counts as right. Missing when nobody knows it. */
  expected?: Value;
  base?: Run;
  head?: Run;
}

/** Where a change stands. Computed, never stored. */
export interface Standing {
  total: number;
  accepted: number;
  sentBack: number;
  engineer: number;
  /** Ids of points without a decision that counts. */
  open: string[];
  /** The open ones that had a decision before the files or a result changed. */
  stale: string[];
  /** Changed files only the `rest` point holds. */
  notCovered: string[];
  /** Examples. */
  passed: number;
  failed: number;
  notTried: number;
  /** Points without any example that passed or failed. */
  unchecked: string[];
  /** Every point is accepted, and there is at least one. */
  canSign: boolean;
}

export type PointDraft = Pick<
  ChangePoint,
  'text' | 'files' | 'worry' | 'serious' | 'breaks' | 'partlyRead'
> & {
  kind: 'asked' | 'extra';
};

/** A decided point that is not in the change any more, kept so the person sees where it went. */
export const GonePointSchema = z.object({ text: z.string(), decision: DecisionSchema });
export type GonePoint = z.infer<typeof GonePointSchema>;

/** Numbers are the same within one part in a billion, so 0.1 + 0.2 is 0.3. */
function sameValue(a: Value, b: Value): boolean {
  if (typeof a !== 'number' || typeof b !== 'number') return a === b;
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
}

/** The AI said two different things are right, and no person has picked one. */
export const hasTwoAnswers = ({ sameAsBefore, by, blind, expected }: Example): boolean =>
  !sameAsBefore &&
  by === 'ai' &&
  blind !== undefined &&
  blind !== null &&
  !sameValue(blind, expected);

/** What came of an example on exactly this version of the code. */
export function outcomeOf(example: Example, runs: Run[], version: string): Outcome {
  const on = (side: Run['side']): Run | undefined =>
    runs.findLast(
      (run) => run.exampleId === example.id && run.side === side && run.version === version,
    );
  const base = on('base');
  const head = on('head');
  const unsure = hasTwoAnswers(example);
  const expected = example.sameAsBefore ? base?.actual : unsure ? undefined : example.expected;
  const answer = (result: Outcome['result'], why: string): Outcome => ({
    result,
    why,
    ...(expected !== undefined && { expected }),
    ...(base && { base }),
    ...(head && { head }),
  });

  if (!head) return answer('not tried', 'Not run on this version.');
  if (head.problem !== undefined || head.actual === undefined)
    return answer('not tried', `It stopped: ${head.problem ?? 'it gave no value.'}`);
  if (example.sameAsBefore && expected === undefined)
    return answer('not tried', 'The old code gave no value.');
  if (unsure)
    return answer(
      'not tried',
      `The AI gave two answers for what it should be: ${valueText(example.expected)} and ${valueText(example.blind ?? null)}. Pick one.`,
    );
  if (expected !== undefined && sameValue(head.actual, expected)) return answer('passed', '');
  return answer(
    'failed',
    `It should be ${valueText(expected ?? null)}. It is ${valueText(head.actual)}.`,
  );
}

/** The sentence of a point. A sentence of the AI says so, wherever it is written down. */
export const pointText = ({ by, text }: ChangePoint): string =>
  by === 'ai' ? `${text} (written by AI)` : text;

/** The kind that counts: the person's label, else the AI's. */
export const kindOf = (point: ChangePoint): PointKind => point.label?.kind ?? point.kind;

/** Where an example goes when its own point is not known. An asked point first, so nothing is lost. */
export const mainPoint = (points: ChangePoint[]): ChangePoint | undefined =>
  points.find((point) => kindOf(point) === 'asked') ?? points[0];

const sameFiles = (a: string[], b: string[]): boolean => {
  const [left, right] = [new Set(a), new Set(b)];
  return left.size === right.size && [...left].every((path) => right.has(path));
};

/** Gives the hash of a list of files as they are now. The server makes it from fingerprints. */
export type Stamp = (files: string[]) => string;

/** True when the AI wrote this sentence about other code than there is now. It may be false today. */
export const isOutOfDate = ({ by, writtenFor, files }: ChangePoint, stamp: Stamp): boolean =>
  by === 'ai' && writtenFor !== undefined && writtenFor !== stamp(files);

/** What a new draft may not take away: what the person set, and what ever failed. */
export const mustStay = (example: Example, runs: Run[] = []): boolean =>
  example.by === 'person' ||
  runs.some(
    ({ exampleId, version }) =>
      exampleId === example.id && outcomeOf(example, runs, version).result === 'failed',
  );

/**
 * Puts a new AI draft in place of the old one. A point the person wrote stays. So does one they
 * decided or labelled, as long as its sentence is about the code as it is now.
 * `heirs` says which new point took the place of which old one, by old id.
 * `newId` must never give an id twice.
 */
export function mergeDraft(
  old: ChangePoint[],
  drafts: PointDraft[],
  newId: () => string,
  stamp: Stamp,
): { points: ChangePoint[]; heirs: Map<string, string> } {
  const stays = (point: ChangePoint): boolean =>
    point.by !== 'ai' ||
    ((point.label ?? point.decision) !== undefined && !isOutOfDate(point, stamp));
  const kept = old.filter(stays);
  const replaced = old.filter((point) => !stays(point));
  // The tool's own points hold leftovers, so a draft on the same files still says something new.
  const spoken = kept.filter((point) => point.by !== 'tool');
  const heirs = new Map<string, string>();
  const fresh = drafts
    .filter((draft) => !spoken.some((point) => sameFiles(point.files, draft.files)))
    .map(({ text, files, worry, kind, serious, breaks, partlyRead }): ChangePoint => {
      const id = newId();
      const before = closest(replaced, files);
      if (before && !heirs.has(before.id)) heirs.set(before.id, id);
      const was = before?.decision ? { text: before.text, decision: before.decision } : before?.was;
      return {
        id,
        text,
        kind,
        files,
        worry,
        ...(serious && { serious }),
        ...(breaks && { breaks }),
        ...(partlyRead?.length && { partlyRead }),
        by: 'ai',
        writtenFor: stamp(files),
        ...(was && { was }),
        ...(before?.label && { label: before.label }),
      };
    });
  return { points: [...kept, ...fresh], heirs };
}

/** The point that shares the most files with these. */
function closest(points: ChangePoint[], files: string[]): ChangePoint | undefined {
  const mine = new Set(files);
  const shared = (point: ChangePoint): number =>
    point.files.filter((path) => mine.has(path)).length;
  return points.reduce<ChangePoint | undefined>(
    (best, point) => (shared(point) > (best ? shared(best) : 0) ? point : best),
    undefined,
  );
}

/** Starts the log line that keeps a worry when its point is replaced. The record reads it back. */
export const REPLACED = 'AI guess, replaced: ';

/**
 * A new draft with all that hangs on it. An example that must stay follows its point to the new
 * point in its place. The other examples of points that are gone go too, with their runs.
 * `replaced` holds a log detail by point id for each worry that would be lost.
 * `gone` are decided points that no new point took the place of.
 */
export function takeDraft(
  now: { points?: ChangePoint[]; examples?: Example[]; runs?: Run[] },
  files: FileChange[],
  drafts: PointDraft[],
  newId: () => string,
  stamp: Stamp,
): {
  points: ChangePoint[];
  examples: Example[];
  runs: Run[];
  replaced: { target: string; detail: string }[];
  gone: GonePoint[];
} {
  const before = now.points ?? [];
  const { points, heirs } = mergeDraft(settlePoints(before, files), drafts, newId, stamp);
  const kept = new Set(points.map((point) => point.id));
  const examples = (now.examples ?? []).flatMap((example): Example[] => {
    if (kept.has(example.pointId)) return [example];
    const pointId = heirs.get(example.pointId) ?? mainPoint(points)?.id;
    return pointId !== undefined && mustStay(example, now.runs) ? [{ ...example, pointId }] : [];
  });
  const known = new Set(examples.map((example) => example.id));
  const lost = before.filter((point) => point.by !== 'tool' && !kept.has(point.id));
  return {
    points,
    examples,
    runs: (now.runs ?? []).filter((run) => known.has(run.exampleId)),
    replaced: lost
      .filter((point) => point.worry)
      .map((point) => ({ target: point.id, detail: `${REPLACED}${point.worry}` })),
    gone: lost.flatMap(({ id, text, decision }) =>
      decision && !heirs.has(id) ? [{ text, decision }] : [],
    ),
  };
}

/** Fits the points to the change as it is now, and makes the tool's own points again. */
export function settlePoints(points: ChangePoint[], files: FileChange[]): ChangePoint[] {
  const changed = new Set(files.map((file) => file.path));
  const spoken = points
    .filter((point) => point.by !== 'tool')
    .map((point) => ({ ...point, files: point.files.filter((path) => changed.has(path)) }))
    .filter((point) => point.files.length > 0);

  const tool = (
    id: 'check' | 'rest',
    paths: string[],
    text: string,
    serious = false,
  ): ChangePoint[] => {
    if (paths.length === 0) return [];
    const decision = points.find((point) => point.id === id)?.decision;
    const point: ChangePoint = { id, text, kind: id, files: paths, worry: '', by: 'tool' };
    return [{ ...point, ...(serious && { serious }), ...(decision && { decision }) }];
  };
  const checks = files.filter(isOldCheck);
  const paths = checks.map((file) => file.path);
  const having = (what: CheckChange): number =>
    checks.filter((file) => checkChange(file) === what).length;
  const said = [
    [having('deleted'), 'deleted'],
    [having('changed'), 'changed'],
    [having('moved'), 'only moved'],
  ] as const;
  const covered = new Set([...spoken.flatMap((point) => point.files), ...paths]);
  const rest = files.map((file) => file.path).filter((path) => !covered.has(path));
  return [
    ...spoken,
    ...tool(
      'check',
      paths,
      `Existing checks: ${said
        .filter(([n]) => n > 0)
        .map(([n, what]) => `${counted(n, 'file')} ${what}`)
        .join(', ')}.`,
      having('deleted') + having('changed') > 0,
    ),
    ...tool(
      'rest',
      rest,
      `${counted(rest.length, 'changed file is', 'changed files are')} in no point.`,
    ),
  ];
}

/** A check that was there before. One that moved out of the test folder counts: it may not run any more. */
const isOldCheck = ({ path, oldPath, status }: FileChange): boolean =>
  status !== 'added' && (isTest(path) || (oldPath !== undefined && isTest(oldPath)));

export type CheckChange = 'deleted' | 'changed' | 'moved';

/** What happened to a file of existing checks. moved: another place, the same content, still a check. */
export const checkChange = ({ path, status, additions, deletions }: FileChange): CheckChange =>
  status === 'removed'
    ? 'deleted'
    : status === 'renamed' && additions + deletions === 0 && isTest(path)
      ? 'moved'
      : 'changed';

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Stable text of all that a decision rests on. The server hashes it.
 * The words of a point are not in it: new code or a new result reopens a point, a new word does not.
 * `intent` is what the person wanted, once they rewrote it.
 */
export function evidenceOf(
  point: ChangePoint,
  fingerprints: Record<string, string>,
  examples: Example[],
  outcomes: Record<string, Outcome>,
  intent?: string,
): string {
  const files = [...new Set(point.files)]
    .sort(byText)
    .map((path) => [path, ownValue(fingerprints, path) ?? '']);
  const results = examples
    .filter((example) => example.pointId === point.id)
    .sort((a, b) => byText(a.id, b.id))
    .map(({ id }) => {
      const { expected, result, head } = ownValue(outcomes, id) ?? {};
      return { id, expected, result, actual: head?.actual };
    });
  return JSON.stringify({ files, results, intent });
}

/** The same evidence in its three parts: the code, the examples, and what the person asked for. */
export function evidenceParts(text: string): Record<EvidencePart, string> {
  const { files, results, intent } = JSON.parse(text) as Record<string, unknown>;
  return {
    code: JSON.stringify(files),
    examples: JSON.stringify(results),
    request: JSON.stringify(intent ?? null),
  };
}

/** Which parts differ from what a decision was made on. Empty when that was not kept. */
export const changedSince = (
  seen: Decision['seen'],
  now: Record<EvidencePart, string>,
): EvidencePart[] =>
  seen ? (['code', 'examples', 'request'] as const).filter((part) => seen[part] !== now[part]) : [];

/** Where a change stands. Only decisions on the current evidence count. */
export function standingOf(
  points: ChangePoint[],
  examples: Example[],
  outcomes: Record<string, Outcome>,
  evidence: Record<string, string>,
): Standing {
  const counts = ({ id, decision }: ChangePoint): boolean =>
    decision !== undefined && decision.evidence === ownValue(evidence, id);
  const verdicts = (verdict: PointVerdict): number =>
    points.filter((point) => counts(point) && point.decision?.verdict === verdict).length;
  const open = points.filter((point) => !counts(point));

  const known = new Set(points.map((point) => point.id));
  const results = examples
    .filter((example) => known.has(example.pointId))
    .map(({ id, pointId }) => ({
      pointId,
      result: ownValue(outcomes, id)?.result ?? 'not tried',
    }));
  const having = (result: Outcome['result']): number =>
    results.filter((item) => item.result === result).length;
  const tried = new Set(
    results.filter(({ result }) => result !== 'not tried').map(({ pointId }) => pointId),
  );
  const accepted = verdicts('accepted');
  return {
    total: points.length,
    accepted,
    sentBack: verdicts('sent back'),
    engineer: verdicts('engineer'),
    open: open.map((point) => point.id),
    stale: open.filter((point) => point.decision).map((point) => point.id),
    notCovered: points.find((point) => point.kind === 'rest')?.files ?? [],
    passed: having('passed'),
    failed: having('failed'),
    notTried: having('not tried'),
    unchecked: points.filter((point) => !tried.has(point.id)).map((point) => point.id),
    canSign: points.length > 0 && accepted === points.length,
  };
}

/**
 * Ids of the points that touch a part the person marked as risky, also when a file was moved out
 * of one. A mark the AI drafted does not count.
 */
export function engineerPoints(
  points: ChangePoint[],
  files: FileChange[],
  parts: Part[],
): string[] {
  const risky = new Set(
    files
      .filter(({ path, oldPath }) =>
        [path, oldPath].some((at) => at !== undefined && isMarked(partOf(parts, at))),
      )
      .map((file) => file.path),
  );
  return points
    .filter((point) => point.files.some((path) => risky.has(path)))
    .map((point) => point.id);
}

const isMarked = (part: Part | null): boolean => part?.risky === true && part.by === 'person';

/**
 * What is known about a point, worst first. Facts come before guesses:
 * failed: an example failed, or an existing check was deleted or changed.
 * problem: a serious worry of the AI, or a part the person marked as risky.
 * extra: nobody asked for it. unchecked: no example gave a result. passed: every one passed.
 */
export const POINT_GROUPS = ['failed', 'problem', 'extra', 'unchecked', 'passed'] as const;
export type PointGroup = (typeof POINT_GROUPS)[number];

export function groupOf(
  point: ChangePoint,
  examples: Example[],
  outcomes: Record<string, Outcome>,
  needsEngineer: string[],
): PointGroup {
  const results = examples
    .filter((example) => example.pointId === point.id)
    .map(({ id }) => ownValue(outcomes, id)?.result);
  if (results.includes('failed') || (point.kind === 'check' && point.serious)) return 'failed';
  if (point.serious || needsEngineer.includes(point.id)) return 'problem';
  if (kindOf(point) === 'extra') return 'extra';
  return results.length > 0 && results.every((result) => result === 'passed')
    ? 'passed'
    : 'unchecked';
}

/**
 * By group. Within one, first what may break a sentence of the person and what the person set
 * the right value of, then the first path. Never the AI's order.
 */
export function pointOrder(
  points: ChangePoint[],
  examples: Example[],
  outcomes: Record<string, Outcome>,
  needsEngineer: string[],
): ChangePoint[] {
  const own = new Set(examples.filter(({ by }) => by === 'person').map(({ pointId }) => pointId));
  const keyed = points.map((point) => ({
    point,
    rank: POINT_GROUPS.indexOf(groupOf(point, examples, outcomes, needsEngineer)),
    later: point.breaks || own.has(point.id) ? 0 : 1,
    path: [...point.files].sort(byText)[0] ?? '',
  }));
  return keyed
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.later - b.later ||
        byText(a.path, b.path) ||
        byText(a.point.text, b.point.text) ||
        byText(a.point.id, b.point.id),
    )
    .map(({ point }) => point);
}
