import type { ApprovalRequest, ReviewEdit, ReviewState, VerdictRequest } from '@p32/core';
import { useMutation } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api, errorText } from '../../api/client.ts';
import { toast } from '../../design/toast.tsx';
import { useDrawn } from '../../state/drawn.ts';
import { setRefused } from './refused.ts';
import { reviewMutation, sendOnce } from './reviewMutation.ts';
import { drawnVersions, whyNoVerdict } from './review.ts';
import { useMoveOn } from './useMoveOn.ts';

export interface ReviewActions {
  /** A verdict on files that were not on screen is not sent. */
  settle: (request: Omit<VerdictRequest, 'fingerprints'>) => void;
  /** Why no verdict can be given on these files now, or ''. */
  blocked: (paths: string[]) => string;
  markSeen: (target: string) => void;
  edit: (edit: ReviewEdit) => void;
  close: (request: ApprovalRequest) => void;
  reopen: () => void;
  /** Compares with another commit of the base branch. */
  moveBase: (sha: string) => void;
  busy: boolean;
}

/** Everything that changes a review. A verdict says which version of the code was on screen. */
export function useReviewActions(state: ReviewState | undefined): ReviewActions {
  const id = state?.review.id ?? '';
  const drawn = useDrawn();
  const { mutate, isPending } = useMutation(reviewMutation);
  const moveOn = useMoveOn();
  const run = useCallback((send: () => Promise<ReviewState>) => mutate({ id, send }), [id, mutate]);
  const markSeen = useCallback(
    (target: string) => run(() => api.markSeen(id, { target })),
    [id, run],
  );
  const blocked = (paths: string[]) => (state ? whyNoVerdict(paths, state, drawn) : '');
  return {
    blocked,
    settle: (request) => {
      const reason = request.verdict === null ? '' : blocked(request.paths);
      if (reason) return toast(reason, 'removed');
      const fingerprints = drawnVersions(request.paths, id, drawn);
      const send = sendOnce(JSON.stringify([id, request, fingerprints]), () =>
        api.setVerdict(id, { ...request, fingerprints }).catch((error: unknown) => {
          setRefused({ reviewId: id, paths: request.paths, text: errorText(error) });
          throw error;
        }),
      );
      if (!send || !state) return;
      const undo = (requests: VerdictRequest[]) => {
        for (const step of requests) run(() => api.setVerdict(id, step));
      };
      const onTaken = moveOn({ request, before: state.review, undo });
      setRefused(null);
      run(async () => {
        const next = await send();
        onTaken(next);
        return next;
      });
    },
    markSeen,
    edit: (edit) => run(() => api.editReview(id, edit)),
    close: (request) => mutate({ id, kind: 'decision', send: () => api.settle(id, request) }),
    moveBase: (sha) => run(() => api.moveBase(id, { sha })),
    reopen: () => run(() => api.reopen(id)),
    busy: isPending,
  };
}
