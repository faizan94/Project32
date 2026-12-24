import { QueryClient, useQuery } from '@tanstack/react-query';
import { api } from './client.ts';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5_000 } },
});

export const keys = {
  overlay: ['overlay'],
  refs: ['refs'],
  reviews: ['reviews'],
  review: (id: string) => ['review', id],
  record: (id: string) => ['record', id],
};

export const useProject = () => useQuery({ queryKey: ['project'], queryFn: api.project });
export const useRefs = () => useQuery({ queryKey: keys.refs, queryFn: api.refs });
export const useModels = () =>
  useQuery({ queryKey: ['models'], queryFn: api.models, staleTime: 60_000 });
export const useReviews = () => useQuery({ queryKey: keys.reviews, queryFn: api.reviews });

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
    queryFn: () => api.review(id ?? ''),
    enabled: id !== null,
  });

/**
 * The map of a review. stamp changes when the code under review changes, so it is read again.
 * The old map stays on screen until the new one is there.
 */
export const useReviewDiff = (id: string | null, stamp: string | undefined) =>
  useQuery({
    queryKey: ['review-diff', id, stamp],
    queryFn: () => api.reviewDiff(id ?? ''),
    enabled: id !== null && stamp !== undefined,
    placeholderData: (old, query) => (query?.queryKey[1] === id ? old : undefined),
  });

export const useFile = (path: string, ref?: string) =>
  useQuery({ queryKey: ['file', path, ref], queryFn: () => api.file(path, ref) });

/** The fingerprint is part of the key, so the text on screen always belongs to it or is newer. */
export const useReviewPatch = (id: string, path: string, fingerprint: string | undefined) =>
  useQuery({
    queryKey: ['review-patch', id, path, fingerprint],
    queryFn: () => api.reviewPatch(id, path),
  });

export const useRecord = (id: string) =>
  useQuery({ queryKey: keys.record(id), queryFn: () => api.record(id), staleTime: 0 });

/** Reads everything again, for when the code changed on disk. */
export const refreshAll = (): void =>
  void queryClient.invalidateQueries({
    predicate: (query) => query.queryKey[0] !== keys.overlay[0],
  });
