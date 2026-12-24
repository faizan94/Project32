import type { ApprovalRequest, ReviewEdit, ReviewState, VerdictRequest } from '@p32/core';
import { useMutation } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api, errorText } from '../../api/client.ts';
import { keys, queryClient } from '../../api/queries.ts';
import { toast } from '../../design/toast.tsx';
import { setRefused } from './refused.ts';

export interface ReviewActions {
  settle: (request: Omit<VerdictRequest, 'fingerprints'>) => void;
  markSeen: (target: string) => void;
  edit: (edit: ReviewEdit) => void;
  close: (request: ApprovalRequest) => void;
  reopen: () => void;
  busy: boolean;
}

/**
 * Everything that changes a review. Requests run one after the other, so answers arrive in order.
 * Pass the state on screen: a verdict says which version of the code the person saw.
 */
export function useReviewActions(state: ReviewState | undefined): ReviewActions {
  const id = state?.review.id ?? '';
  const seen = state?.fingerprints ?? {};
  const { mutate, isPending } = useMutation({
    scope: { id: 'review' },
    mutationFn: (send: () => Promise<ReviewState>) => send(),
    onSuccess: (next) => {
      queryClient.setQueryData(keys.review(id), next);
      void queryClient.invalidateQueries({ queryKey: keys.reviews });
      void queryClient.invalidateQueries({ queryKey: keys.record(id) });
      // Closing a review in a plain folder also saves a snapshot.
      if (next.review.approval) void queryClient.invalidateQueries({ queryKey: keys.refs });
    },
    onError: (error) => {
      toast(errorText(error), 'removed');
      // The code may have changed. Show how it is now.
      void queryClient.invalidateQueries({ queryKey: keys.review(id) });
    },
  });
  const markSeen = useCallback(
    (target: string) => mutate(() => api.markSeen(id, { target })),
    [id, mutate],
  );
  return {
    settle: (request) => {
      const fingerprints = Object.fromEntries(
        request.paths.map((path) => [path, seen[path] ?? '']),
      );
      setRefused(null);
      mutate(() =>
        api.setVerdict(id, { ...request, fingerprints }).catch((error: unknown) => {
          setRefused({ reviewId: id, paths: request.paths, text: errorText(error) });
          throw error;
        }),
      );
    },
    markSeen,
    edit: (edit) => mutate(() => api.editReview(id, edit)),
    close: (request) => mutate(() => api.settle(id, request)),
    reopen: () => mutate(() => api.reopen(id)),
    busy: isPending,
  };
}
