import type { NewReview, ReviewState } from '@p32/core';
import { api } from '../../api/client.ts';
import { forgetReview, keys, queryClient } from '../../api/queries.ts';

/**
 * Creates a review, of a pull request when a number is given. null when the person cancelled
 * meanwhile. The server cannot stop half way, so a review that still came out is deleted.
 */
export async function startReview(
  request: NewReview,
  pullNumber: number | undefined,
  signal: AbortSignal,
): Promise<ReviewState | null> {
  const pull = pullNumber === undefined ? null : await api.pullRequest(pullNumber);
  if (signal.aborted) return null;
  const range = pull ? { base: pull.base, head: pull.headRef } : {};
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
