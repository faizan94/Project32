import type { NewReview, PullRequestRefs, ReviewState } from '@p32/core';
import { api } from '../../api/client.ts';
import { forgetReview, keys, queryClient } from '../../api/queries.ts';

export interface Pull {
  number: number;
  /** Fetched before, and its note was on screen. */
  read?: PullRequestRefs | undefined;
  /** Gets a pull request that needs a word of explanation. Nothing is started then. */
  onNote: (refs: PullRequestRefs) => void;
}

/**
 * Creates a review, of a pull request when one is given. null when the person cancelled
 * meanwhile, or first has a note to read. The server cannot stop half way, so a review that
 * still came out is deleted.
 */
export async function startReview(
  request: NewReview,
  pull: Pull | undefined,
  signal: AbortSignal,
): Promise<ReviewState | null> {
  const refs = pull && (pull.read ?? (await api.pullRequest(pull.number)));
  if (signal.aborted) return null;
  if (refs?.note && !pull?.read) {
    pull?.onNote(refs);
    return null;
  }
  const range = refs ? { base: refs.base, head: refs.headRef } : {};
  const state = await api.createReview({ ...request, ...range });
  const { id } = state.review;
  if (signal.aborted) await api.deleteReview(id);
  else queryClient.setQueryData(keys.review(id), state);
  void queryClient.invalidateQueries({ queryKey: keys.reviews });
  return signal.aborted ? null : state;
}

export async function deleteReview(id: string): Promise<void> {
  await api.deleteReview(id);
  forgetReview(id);
  void queryClient.invalidateQueries({ queryKey: keys.reviews });
}
