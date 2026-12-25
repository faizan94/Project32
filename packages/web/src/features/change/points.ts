import {
  type ChangePoint,
  groupOf,
  hasTwoAnswers,
  ownValue,
  POINT_GROUPS,
  type PointEvidence,
  type PointGroup,
  pointOrder,
  type PointVerdict,
  type ReviewState,
} from '@p32/core';
import { gaveText, shouldBeText } from './words.ts';

/** The points in the order of the screen: worst first. It never follows the order of the AI. */
export const orderedPoints = ({ review, outcomes, needsEngineer }: ReviewState): ChangePoint[] =>
  pointOrder(review.points ?? [], review.examples ?? [], outcomes, needsEngineer);

/** The same points under the heading they belong to. A heading without points is left out. */
export function groupedPoints(
  points: ChangePoint[],
  { review, outcomes, needsEngineer }: ReviewState,
): { group: PointGroup; points: ChangePoint[] }[] {
  const of = (point: ChangePoint): PointGroup =>
    groupOf(point, review.examples ?? [], outcomes, needsEngineer);
  return POINT_GROUPS.map((group) => ({
    group,
    points: points.filter((point) => of(point) === group),
  })).filter((item) => item.points.length > 0);
}

/** The next point without a decision after this one, going round at the end. null when all are done. */
export function nextOpen(ids: string[], current: string | null, open: string[]): string | null {
  const at = current === null ? -1 : ids.indexOf(current);
  const order = [...ids.slice(at + 1), ...ids.slice(0, at + 1)];
  return order.find((id) => open.includes(id)) ?? null;
}

/** The point to show: the wanted one, else the first undecided one, else the first. */
export function pickPoint(ids: string[], wanted: string | null, open: string[]): string | null {
  if (wanted !== null && ids.includes(wanted)) return wanted;
  return nextOpen(ids, null, open) ?? ids[0] ?? null;
}

/** Why a decision cannot be sent now, or ''. What is on screen must be what counts now. */
export function whyNoDecision(
  verdict: PointVerdict,
  shown: PointEvidence | undefined,
  state: ReviewState,
): string {
  if (state.review.approval) return 'This change is closed.';
  if (!shown) return 'This point is still loading.';
  if (shown.evidence !== ownValue(state.evidence, shown.point.id))
    return 'Something changed while you looked. Look at this point again.';
  return verdict === 'accepted' && state.outOfDate.includes(shown.point.id)
    ? 'The code changed after this was written. Read the new version first.'
    : '';
}

/** Why the person has to write a reason to accept this, or ''. The server asks for the same. */
export function whyNote({ point, examples }: Pick<PointEvidence, 'point' | 'examples'>): string {
  if (examples.some(({ outcome }) => outcome.result === 'failed')) return 'An example failed.';
  if (examples.some(({ example }) => hasTwoAnswers(example)))
    return 'The AI gave two answers for what it should be, and nobody picked one.';
  if (point.kind === 'check' && point.serious) return 'A check was deleted or changed.';
  return point.kind === 'rest' ? 'Nobody described these files.' : '';
}

/** What is wrong, as far as the screen knows it. A start for the note on "Needs changes". */
export function whatIsWrong({
  point,
  examples,
}: Pick<PointEvidence, 'point' | 'examples'>): string {
  const failed = examples
    .filter(({ outcome }) => outcome.result === 'failed')
    .map(
      ({ example, outcome }) =>
        `${example.given} Should be ${shouldBeText(example, outcome.expected)}, is ${gaveText(outcome.head).text}.`,
    );
  return failed.length > 0 ? failed.join('\n') : point.worry;
}

const WORST_FIRST = { failed: 0, 'not tried': 1, passed: 2 };

/** A failed example must not stand below the ones that passed. */
export const worstFirst = ({ examples }: PointEvidence): PointEvidence['examples'] =>
  examples.toSorted((a, b) => WORST_FIRST[a.outcome.result] - WORST_FIRST[b.outcome.result]);

/** Evidence is kept by its hash, and new words, a decision or a label do not change the hash. */
export const withPoint = (shown: PointEvidence, point: ChangePoint): PointEvidence => ({
  ...shown,
  point,
});

/** The points the AI may write examples for that have none. */
export const withoutExamples = ({ review }: ReviewState): ChangePoint[] =>
  (review.points ?? []).filter(
    (point) =>
      point.by !== 'tool' && !(review.examples ?? []).some(({ pointId }) => pointId === point.id),
  );
