import { z } from 'zod';
import { byPath, ownValue } from './by-path.ts';
import type { FileChange } from './change.ts';
import { isTest } from './order.ts';
import { counted } from './words.ts';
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
});
export type Decision = z.infer<typeof DecisionSchema>;

/** One behaviour sentence about a change. */
export const ChangePointSchema = z.object({
  id: z.string(),
  text: z.string(),
  kind: PointKindSchema,
  files: z.array(z.string()),
  /** What the AI thinks may be wrong. A guess. Empty when there is none. */
  worry: z.string(),
  /** Files the AI got only a part of. Their code must be opened before an accept. */
  partlyRead: z.array(z.string()).optional(),
  by: z.enum(['ai', 'tool', 'person']),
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
  case: z.enum(['once', 'again', 'none', 'other', 'before']),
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

export type PointDraft = Pick<ChangePoint, 'text' | 'files' | 'worry' | 'partlyRead'> & {
  kind: 'asked' | 'extra';
};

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
  if (unsure) {
    const [one, other] = [example.expected, example.blind].map((value) => JSON.stringify(value));
    return answer(
      'not tried',
      `The AI gave two answers for what is right: ${one} and ${other}. Pick one.`,
    );
  }
  if (expected !== undefined && sameValue(head.actual, expected)) return answer('passed', '');
  return answer(
    'failed',
    `Right is ${JSON.stringify(expected)}. It gave ${JSON.stringify(head.actual)}.`,
  );
}

/** The sentence of a point. A sentence of the AI says so, wherever it is written down. */
export const pointText = ({ by, text }: ChangePoint): string =>
  by === 'ai' ? `AI guess: ${text}` : text;

/** The kind that counts: the person's label, else the AI's. */
export const kindOf = (point: ChangePoint): PointKind => point.label?.kind ?? point.kind;

const sameFiles = (a: string[], b: string[]): boolean => {
  const [left, right] = [new Set(a), new Set(b)];
  return left.size === right.size && [...left].every((path) => right.has(path));
};

/**
 * Puts a new AI draft in place of the old one. What the person touched stays as it is.
 * `newId` must never give an id twice. The caller drops the examples of points that are gone.
 */
export function mergeDraft(
  old: ChangePoint[],
  drafts: PointDraft[],
  newId: () => string,
): ChangePoint[] {
  const kept = old.filter((point) => point.label || point.decision || point.by === 'person');
  // The tool's own points hold leftovers, so a draft on the same files still says something new.
  const spoken = kept.filter((point) => point.by !== 'tool');
  const fresh = drafts
    .filter((draft) => !spoken.some((point) => sameFiles(point.files, draft.files)))
    .map(({ text, files, worry, kind, partlyRead }): ChangePoint => ({
      id: newId(),
      text,
      kind,
      files,
      worry,
      ...(partlyRead?.length && { partlyRead }),
      by: 'ai',
    }));
  return [...kept, ...fresh];
}

/** Starts the log line that keeps a worry when its point is replaced. The record reads it back. */
export const REPLACED = 'AI guess, replaced: ';

/**
 * A new draft with all that hangs on it: examples and runs of points that are gone go too.
 * `replaced` holds a log detail by point id for each worry that would be lost.
 */
export function takeDraft(
  now: { points?: ChangePoint[]; examples?: Example[]; runs?: Run[] },
  files: FileChange[],
  drafts: PointDraft[],
  newId: () => string,
): {
  points: ChangePoint[];
  examples: Example[];
  runs: Run[];
  replaced: { target: string; detail: string }[];
} {
  const old = settlePoints(now.points ?? [], files);
  const points = mergeDraft(old, drafts, newId);
  const kept = new Set(points.map((point) => point.id));
  const examples = (now.examples ?? []).filter((example) => kept.has(example.pointId));
  const known = new Set(examples.map((example) => example.id));
  return {
    points,
    examples,
    runs: (now.runs ?? []).filter((run) => known.has(run.exampleId)),
    replaced: (now.points ?? [])
      .filter((point) => point.worry && !kept.has(point.id))
      .map((point) => ({ target: point.id, detail: `${REPLACED}${point.worry}` })),
  };
}

/** Fits the points to the change as it is now, and makes the tool's own points again. */
export function settlePoints(points: ChangePoint[], files: FileChange[]): ChangePoint[] {
  const changed = new Set(files.map((file) => file.path));
  const spoken = points
    .filter((point) => point.by !== 'tool')
    .map((point) => ({ ...point, files: point.files.filter((path) => changed.has(path)) }))
    .filter((point) => point.files.length > 0);

  const tool = (id: 'check' | 'rest', paths: string[], text: string): ChangePoint[] => {
    if (paths.length === 0) return [];
    const decision = points.find((point) => point.id === id)?.decision;
    const point: ChangePoint = { id, text, kind: id, files: paths, worry: '', by: 'tool' };
    return [decision ? { ...point, decision } : point];
  };
  // A check that moved out of the test folder counts too: it may not run any more.
  const checks = files
    .filter(
      ({ path, oldPath, status }) =>
        status !== 'added' && (isTest(path) || (oldPath !== undefined && isTest(oldPath))),
    )
    .map((file) => file.path);
  const covered = new Set([...spoken.flatMap((point) => point.files), ...checks]);
  const rest = files.map((file) => file.path).filter((path) => !covered.has(path));
  return [
    ...spoken,
    ...tool(
      'check',
      checks,
      `${counted(checks.length, 'existing check was', 'existing checks were')} changed or deleted.`,
    ),
    ...tool(
      'rest',
      rest,
      `${counted(rest.length, 'changed file', 'changed files')} that no point speaks about.`,
    ),
  ];
}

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

/** Ids of the points that touch a risky part, also when a file was moved out of one. */
export function engineerPoints(
  points: ChangePoint[],
  files: FileChange[],
  parts: Part[],
): string[] {
  const risky = new Set(
    files
      .filter(({ path, oldPath }) =>
        [path, oldPath].some((at) => at !== undefined && partOf(parts, at)?.risky),
      )
      .map((file) => file.path),
  );
  return points
    .filter((point) => point.files.some((path) => risky.has(path)))
    .map((point) => point.id);
}

/** Failed, needs engineer, extra, not tried, passed. Then the first path. Never the AI's order. */
export function pointOrder(
  points: ChangePoint[],
  examples: Example[],
  outcomes: Record<string, Outcome>,
  needsEngineer: string[],
): ChangePoint[] {
  const rank = (point: ChangePoint): number => {
    const results = examples
      .filter((example) => example.pointId === point.id)
      .map(({ id }) => ownValue(outcomes, id)?.result);
    if (results.includes('failed')) return 0;
    if (needsEngineer.includes(point.id)) return 1;
    if (kindOf(point) === 'extra') return 2;
    return results.length > 0 && results.every((result) => result === 'passed') ? 4 : 3;
  };
  const keyed = points.map((point) => ({
    point,
    rank: rank(point),
    path: [...point.files].sort(byText)[0] ?? '',
  }));
  return keyed
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        byText(a.path, b.path) ||
        byText(a.point.text, b.point.text) ||
        byText(a.point.id, b.point.id),
    )
    .map(({ point }) => point);
}
