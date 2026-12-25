import type { ReviewSummary } from '@p32/core';

interface HomeLists {
  /**
   * Open changes, and closed ones with new code: with a failed example first, then with something
   * to decide, then the rest.
   */
  needsYou: ReviewSummary[];
  done: ReviewSummary[];
}

const needsPerson = ({ state, movedOn }: ReviewSummary): boolean =>
  state === 'open' || movedOn === true;

const rank = ({ standing, movedOn }: ReviewSummary): number =>
  standing && standing.failed > 0 ? 0 : movedOn || (standing && standing.open.length > 0) ? 1 : 2;

const newest = (a: ReviewSummary, b: ReviewSummary): number =>
  a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt > b.createdAt ? -1 : 1;

export function homeLists(reviews: ReviewSummary[]): HomeLists {
  return {
    needsYou: reviews.filter(needsPerson).toSorted((a, b) => rank(a) - rank(b) || newest(a, b)),
    done: reviews.filter((review) => !needsPerson(review)).toSorted(newest),
  };
}

/** How far an open change is, in a few words. */
export function progressText({ standing, problem }: ReviewSummary): string {
  if (problem) return problem;
  if (!standing || standing.total === 0) return 'Not read yet';
  const { total, open, engineer, canSign } = standing;
  if (canSign) return 'Ready to sign off';
  // A point that needs an engineer is still to be decided.
  const left = open.length + engineer;
  return left === 0 ? 'All decided' : `${total - left} of ${total} decided`;
}
