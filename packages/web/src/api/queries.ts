import { type ReviewState, WORKTREE } from '@p32/core';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { api } from './client.ts';

// The server is on this computer, so requests go out also when the browser says it is offline.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 5_000, networkMode: 'always' },
    mutations: { networkMode: 'always' },
  },
});

export const keys = {
  project: ['project'],
  overlay: ['overlay'],
  refs: ['refs'],
  reviews: ['reviews'],
  review: (id: string) => ['review', id],
  record: (id: string) => ['record', id],
  /** All that was read on the points of a review. */
  evidence: (id: string) => ['evidence', id],
  reviewDiff: (id: string | null) => ['review-diff', id],
  file: (path: string, ref: string | undefined, fingerprint: string | undefined) => [
    'file',
    path,
    ref,
    fingerprint,
  ],
};

export const useProject = () => useQuery({ queryKey: keys.project, queryFn: api.project });
export const useRefs = () => useQuery({ queryKey: keys.refs, queryFn: api.refs });
/** Reads the refs again on every use. Wait for isFetchedAfterMount before picking a default. */
export const useFreshRefs = () =>
  useQuery({ queryKey: keys.refs, queryFn: api.refs, staleTime: 0 });
export const useModels = () =>
  useQuery({ queryKey: ['models'], queryFn: api.models, staleTime: 60_000 });
export const useReviews = () => useQuery({ queryKey: keys.reviews, queryFn: api.reviews });
export const useFreshReviews = () =>
  useQuery({ queryKey: keys.reviews, queryFn: api.reviews, staleTime: 0 });

export const useMapDoc = (enabled: boolean) =>
  useQuery({ queryKey: ['map'], queryFn: () => api.map(), enabled });

// Edits are kept in this query until they are saved, so it is never refetched on its own.
export const useOverlay = () =>
  useQuery({
    queryKey: keys.overlay,
    queryFn: api.overlay,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useReview = (id: string | null) =>
  useQuery({
    queryKey: keys.review(id ?? ''),
    queryFn: () => readReview(id ?? ''),
    enabled: id !== null,
    // Files on disk change without a sign. Only asks while the page is visible.
    refetchInterval: ({ state }) => (state.data?.review.head.ref === WORKTREE ? DISK_POLL : false),
    refetchOnWindowFocus: 'always',
  });

const DISK_POLL = 4_000;

/** Only a save tells that the readable copy failed, so that stays until the next save. */
async function readReview(id: string): Promise<ReviewState> {
  const next = await api.review(id);
  const problem = queryClient.getQueryData<ReviewState>(keys.review(id))?.recordProblem;
  return problem ? { ...next, recordProblem: problem } : next;
}

/**
 * The map of a review. stamp changes when the code under review changes, so it is read again.
 * The old map stays on screen until the new one is there.
 */
export const useReviewDiff = (id: string | null, stamp: string | undefined) =>
  useQuery({
    queryKey: [...keys.reviewDiff(id), stamp],
    queryFn: () => api.reviewDiff(id ?? ''),
    enabled: id !== null && stamp !== undefined,
    placeholderData: (old, query) => (query?.queryKey[1] === id ? old : undefined),
  });

/** In a review the fingerprint is part of the key, so changed code is read again. */
export const useFile = (path: string, ref?: string, fingerprint?: string) =>
  useQuery({
    queryKey: keys.file(path, ref, fingerprint),
    queryFn: () => api.file(path, ref),
  });

/**
 * The fingerprint is part of the key, so changed code is read again. The text can be newer than
 * that. The answer has its own fingerprint, and only that one goes with a verdict.
 */
export const useReviewPatch = (id: string, path: string, fingerprint: string | undefined) =>
  useQuery({
    queryKey: ['review-patch', id, path, fingerprint],
    queryFn: () => api.reviewPatch(id, path),
    staleTime: 0,
  });

/**
 * What a decision on a point rests on. hash is ReviewState.evidence[pointId], so new code or a new
 * result is read again. The answer has its own hash, and only that one goes with a decision.
 */
export const useEvidence = (id: string, pointId: string | null, hash: string | undefined) =>
  useQuery({
    queryKey: [...keys.evidence(id), pointId, hash],
    queryFn: () => api.evidence(id, pointId ?? ''),
    enabled: pointId !== null && hash !== undefined,
    staleTime: 0,
  });

/** version changes with the code and the intent. A guide only holds for one of them. */
export const useSavedBrief = (reviewId: string, version: string) =>
  useQuery({
    queryKey: ['saved-brief', reviewId, version],
    queryFn: ({ signal }) => api.savedBrief(reviewId, signal),
    staleTime: Infinity,
  });

export const useRecord = (id: string) =>
  useQuery({ queryKey: keys.record(id), queryFn: () => api.record(id), staleTime: 0 });

/** Forgets a deleted review, so going back in the browser cannot show it as if it were there. */
export function forgetReview(id: string): void {
  for (const queryKey of [keys.review(id), keys.record(id), keys.reviewDiff(id), keys.evidence(id)])
    queryClient.removeQueries({ queryKey });
}

/** Reads everything again, for when the code changed on disk. */
export const refreshAll = (): void =>
  void queryClient.invalidateQueries({
    predicate: (query) => query.queryKey[0] !== keys.overlay[0],
  });
