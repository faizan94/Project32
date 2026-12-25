import {
  type ChangePoint,
  type EvidencePart,
  type Example,
  hasTwoAnswers,
  kindOf,
  ownValue,
  type PointGroup,
  type ReviewState,
  type Run,
  type Value,
  valueText,
} from '@p32/core';
import { plural } from '../../design/format.ts';
import type { Tone } from '../../design/tone.ts';

// The words of the change screen. One word per thing, and the same word everywhere.

/** Stands next to every "Run". Nothing runs without a click there. */
export const RUN_NOTE =
  "This runs the project's code on your computer. It works on a copy, but it is not fully closed off.";

/** Reads what the person typed as the same kind of value as the one it is compared with. */
export function readValue(text: string, like: Value | undefined): Value {
  const typed = text.trim();
  if (typeof like === 'string') return typed;
  if (typed !== '' && Number.isFinite(Number(typed))) return Number(typed);
  const word = typed.toLowerCase();
  if (word === 'yes' || word === 'true') return true;
  if (word === 'no' || word === 'false') return false;
  return word === 'nothing' || word === 'null' ? null : typed;
}

/** What one side of the comparison gave. why: the reason when it gave no value. */
export function gaveText(run: Run | undefined): { text: string; why?: string } {
  if (!run) return { text: 'not run' };
  if (run.problem === undefined && run.actual !== undefined) return { text: valueText(run.actual) };
  return run.problem === undefined ? { text: 'no value' } : { text: 'no value', why: run.problem };
}

/** What it should be. Nobody knows it yet while the AI has two answers. */
export function shouldBeText(example: Example, expected: Value | undefined): string {
  if (hasTwoAnswers(example)) return 'not decided';
  if (expected !== undefined) return valueText(expected);
  return example.sameAsBefore ? 'the same as before' : valueText(example.expected);
}

export const GROUP_TITLES: Record<PointGroup, string> = {
  failed: 'Failed',
  problem: 'Possible problems',
  extra: 'Not asked for',
  unchecked: 'Not checked',
  passed: 'Examples passed',
};

/** The fact a heading already states for every point under it. */
export const GROUP_FACT: Partial<Record<PointGroup, string>> = {
  problem: 'Possible problem',
  extra: 'Not asked for',
  unchecked: 'Not checked',
};

const GROUP_COUNTS: Record<PointGroup, (count: number) => string> = {
  failed: (count) => `${count} failed`,
  problem: (count) => plural(count, 'possible problem'),
  extra: (count) => `${count} not asked for`,
  unchecked: (count) => `${count} not checked`,
  passed: (count) => `${count} with examples passed`,
};

/** "65 files changed. 8 points: 1 failed, 2 possible problems, 5 not checked." */
export function topLine(files: number, groups: { group: PointGroup; count: number }[]): string {
  const total = groups.reduce((sum, { count }) => sum + count, 0);
  const each = groups.map(({ group, count }) => GROUP_COUNTS[group](count)).join(', ');
  return `${plural(files, 'file')} changed. ${plural(total, 'point')}${each && `: ${each}`}.`;
}

/** The files the AI saw only a part of, over all points. */
export const partlyRead = (points: ChangePoint[]): string[] => [
  ...new Set(points.flatMap((point) => point.partlyRead ?? [])),
];

/** One thing that is known about a point. Only a failure has a color. */
export interface Fact {
  text: string;
  tone?: Tone;
  /** The AI said it, so it can be wrong. */
  guess?: boolean;
}

/** What is known about a point, worst first. A plain doubt is left to the page of the point. */
export function factsOf(point: ChangePoint, state: ReviewState): Fact[] {
  const examples = (state.review.examples ?? []).filter(({ pointId }) => pointId === point.id);
  const count = (wanted: string): number =>
    examples.filter(({ id }) => (ownValue(state.outcomes, id)?.result ?? 'not tried') === wanted)
      .length;
  const [failed, passed, notRun] = [count('failed'), count('passed'), count('not tried')];
  const facts: (Fact | false)[] = [
    failed > 0 && { text: `${plural(failed, 'example')} failed`, tone: 'removed' },
    state.outOfDate.includes(point.id) && { text: 'Out of date', tone: 'changed' },
    point.kind === 'check' &&
      point.serious === true && { text: 'A check was deleted or changed', tone: 'removed' },
    point.kind !== 'check' && point.serious === true && { text: 'Possible problem', guess: true },
    kindOf(point) === 'extra' && { text: 'Not asked for', guess: !point.label },
    passed > 0 && { text: `${plural(passed, 'example')} passed` },
    notRun > 0 && { text: `${plural(notRun, 'example')} not run` },
    examples.length === 0 && point.kind !== 'check' && { text: 'Not checked' },
    examples.some(({ by }) => by === 'person') && { text: 'You set what it should be' },
    state.needsEngineer.includes(point.id) && { text: 'In a part you marked for an engineer' },
  ];
  return facts.filter((fact) => fact !== false);
}

const CHANGED: Record<EvidencePart, string> = {
  code: 'the code changed',
  examples: 'an example changed',
  request: 'you changed what you asked for',
};

/** Why a decision does not count any more. The parts are not known for an old decision. */
export const lookAgainText = (parts: EvidencePart[] = []): string =>
  `Look again: ${parts.map((part) => CHANGED[part]).join(' and ') || 'something changed'} after you decided.`;

export interface EndStep {
  /** Where the person stands, in plain words. '' when there is nothing to decide. */
  line: string;
  /** What the one button at the end does. null: there is no button yet. */
  action: 'sign-off' | 'finish' | null;
  /** Why the button cannot be used now, or ''. */
  blocked: string;
}

/** The end of a review. One point that needs changes is enough to finish with that. */
export function endStep({
  standing,
  baseMoved,
}: Pick<ReviewState, 'standing' | 'baseMoved'>): EndStep {
  const { total, open, accepted, sentBack, engineer } = standing;
  if (total === 0) return { line: '', action: null, blocked: '' };
  const isStuck = open.length === 0 && sentBack === 0 && engineer > 0;
  const line = [
    open.length > 0
      ? `${plural(open.length, 'point')} left to decide.`
      : accepted === total
        ? `All ${total} accepted.`
        : `You decided all ${total}.`,
    sentBack > 0 && `${plural(sentBack, 'needs', 'need')} changes.`,
    engineer > 0 && `${plural(engineer, 'needs', 'need')} an engineer.`,
    isStuck && 'You cannot sign off yet.',
    standing.failed > 0 && `${plural(standing.failed, 'example')} failed.`,
    standing.unchecked.length > 0 && `${standing.unchecked.length} not checked.`,
  ];
  const action = sentBack > 0 ? 'finish' : standing.canSign ? 'sign-off' : null;
  return {
    line: line.filter(Boolean).join(' '),
    action,
    blocked: action === 'sign-off' && baseMoved ? 'Choose first what to compare with.' : '',
  };
}

const listed = (title: string, lines: string[]): string[] =>
  lines.length > 0 ? [`${title}\n${lines.map((line) => `- ${line}`).join('\n')}`] : [];

/** What the person signs off on, said once before they do. */
export function signOffText(state: ReviewState): string {
  const { review, standing, gaps } = state;
  const points = review.points ?? [];
  const partly = partlyRead(points);
  return [
    `You accepted all ${plural(standing.total, 'point')}.`,
    ...listed(
      'Examples that failed:',
      failedLines(state, () => true),
    ),
    ...listed(
      'No example checked these:',
      points.filter(({ id }) => standing.unchecked.includes(id)).map(({ text }) => text),
    ),
    ...listed(
      'Possible problems, each one an AI guess:',
      points
        .filter((point) => point.serious && point.worry)
        .map((point) => `${point.text}\n  ${point.worry}`),
    ),
    partly.length > 0 && `The AI read these files only in part: ${partly.join(', ')}`,
    ...(review.leftOut ?? []),
    gaps,
    'Signing off saves your name and the time in the record. Nothing is released or sent.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** The failed examples of the points that pass `of`, one line each. */
function failedLines(
  { review, outcomes }: ReviewState,
  of: (point: ChangePoint | undefined) => boolean,
): string[] {
  return (review.examples ?? []).flatMap((example) => {
    const { result, expected, head } = ownValue(outcomes, example.id) ?? {};
    const now = gaveText(head).text;
    const point = (review.points ?? []).find(({ id }) => id === example.pointId);
    return result === 'failed' && of(point)
      ? [`${example.given} Should be ${shouldBeText(example, expected)}, is ${now}.`]
      : [];
  });
}

/** The message for whoever made the change. Nothing sends it. The person copies it. */
export function finishMessage(state: ReviewState): string {
  const { review, standing } = state;
  const counts = (point: ChangePoint): boolean =>
    point.decision !== undefined && !standing.open.includes(point.id);
  const said = (verdict: 'sent back' | 'engineer'): string[] =>
    (review.points ?? [])
      .filter((point) => point.decision?.verdict === verdict && counts(point))
      .map(({ text, decision }) => `${text}${decision?.note ? `\n  ${decision.note}` : ''}`);
  // What the person accepted with a reason is not something to change.
  const failed = failedLines(
    state,
    (point) => !(point && counts(point) && point.decision?.verdict === 'accepted'),
  );
  const open = standing.open.length;
  return [
    `"${review.title}" needs changes.`,
    ...listed('Needs changes:', said('sent back')),
    ...listed('Questions for an engineer:', said('engineer')),
    ...listed('Examples that failed:', failed),
    open > 0 && `${plural(open, 'point was', 'points were')} not decided.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** The question about one point, to copy and send to an engineer. */
export const engineerQuestion = (title: string, { text, decision, files }: ChangePoint): string =>
  [`Question about "${title}":`, text, decision?.note, `Files: ${files.join(', ')}`]
    .filter(Boolean)
    .join('\n');
