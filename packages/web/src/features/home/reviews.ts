import type { ReviewSummary } from '@p32/core';

export interface HomeLists {
  /** Open changes: with a failed example first, then with open points, then the rest. */
  needsYou: ReviewSummary[];
  done: ReviewSummary[];
}

const rank = ({ standing }: ReviewSummary): number =>
  standing && standing.failed > 0 ? 0 : standing && standing.open.length > 0 ? 1 : 2;

const newest = (a: ReviewSummary, b: ReviewSummary): number =>
  a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt > b.createdAt ? -1 : 1;

export function homeLists(reviews: ReviewSummary[]): HomeLists {
  return {
    needsYou: reviews
      .filter(({ state }) => state === 'open')
      .toSorted((a, b) => rank(a) - rank(b) || newest(a, b)),
    done: reviews.filter(({ state }) => state !== 'open').toSorted(newest),
  };
}

/** The one the person picked, or the first that needs them. */
export const pickedOf = (
  { needsYou, done }: HomeLists,
  pickedId: string | null,
): ReviewSummary | undefined =>
  [...needsYou, ...done].find(({ id }) => id === pickedId) ?? needsYou[0];

/** How far an open change is, in a few words. */
export function progressText({ standing, problem }: ReviewSummary): string {
  if (problem) return problem;
  if (!standing || standing.total === 0) return 'Not started';
  const { total, open, canSign } = standing;
  if (canSign) return 'Ready to sign';
  return open.length === 0 ? 'All decided' : `${total - open.length} of ${total} decided`;
}
