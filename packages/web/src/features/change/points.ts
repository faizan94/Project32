import {
  type ChangePoint,
  type Example,
  hasTwoAnswers,
  ownValue,
  type PointEvidence,
  pointOrder,
  type ReviewState,
} from '@p32/core';
import { plural } from '../../design/format.ts';

/** The points in the order of the screen. It never follows the order of the AI. */
export const orderedPoints = ({ review, outcomes, needsEngineer }: ReviewState): ChangePoint[] =>
  pointOrder(review.points ?? [], review.examples ?? [], outcomes, needsEngineer);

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

/** The files the server must have shown before it takes an accept, and did not yet. */
export const codeToSee = (
  { needsCode }: PointEvidence,
  { review, fingerprints }: ReviewState,
): string[] =>
  needsCode.filter((path) => {
    const now = ownValue(fingerprints, path);
    return now === undefined || ownValue(review.served?.files ?? {}, path) !== now;
  });

/** Why a decision cannot be sent now, or ''. What is on screen must be what counts now. */
export function whyNoDecision(
  verdict: 'accepted' | 'sent back' | 'engineer',
  shown: PointEvidence | undefined,
  state: ReviewState,
): string {
  if (state.review.approval) return 'This change is closed.';
  if (!shown) return 'The evidence is not on screen yet.';
  if (shown.evidence !== ownValue(state.evidence, shown.point.id))
    return 'The code or a result changed. Look at this point again.';
  const left = verdict === 'accepted' ? codeToSee(shown, state).length : 0;
  return left > 0 ? `Open the code of ${plural(left, 'more file')} first.` : '';
}

/** Why the person has to write a note to accept this, or ''. */
export function whyNote({ examples }: Pick<PointEvidence, 'examples'>): string {
  if (examples.some(({ outcome }) => outcome.result === 'failed')) return 'An example failed.';
  if (examples.some(({ example }) => hasTwoAnswers(example)))
    return 'The AI gave two answers for what is right, and nobody picked one.';
  return '';
}

/** What the person wrote on the points they sent back. A start for the note to the builder. */
export const sentBackNote = (points: ChangePoint[]): string =>
  points
    .filter((point) => point.decision?.verdict === 'sent back')
    .map(({ text, decision }) => `- ${text}${decision?.note ? `\n  ${decision.note}` : ''}`)
    .join('\n');

export const examplesOf = (state: ReviewState, pointId: string): Example[] =>
  (state.review.examples ?? []).filter((example) => example.pointId === pointId);

const WORST_FIRST = { failed: 0, 'not tried': 1, passed: 2 };

/** A failed example must not stand below the ones that passed. */
export const worstFirst = ({ examples }: PointEvidence): PointEvidence['examples'] =>
  examples.toSorted((a, b) => WORST_FIRST[a.outcome.result] - WORST_FIRST[b.outcome.result]);

/** Evidence is kept by its hash, and a decision or a label does not change the hash. */
export const withDecision = (
  shown: PointEvidence,
  { decision, label }: ChangePoint,
): PointEvidence => ({ ...shown, point: { ...shown.point, decision, label } });
