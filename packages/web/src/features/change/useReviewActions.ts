import type {
  ApprovalRequest,
  DecisionRequest,
  PointEdit,
  ReviewEdit,
  ReviewState,
  Value,
} from '@p32/core';
import { useMutation } from '@tanstack/react-query';
import { api } from '../../api/client.ts';
import { reviewMutation, sendOnce } from './reviewMutation.ts';

export interface ReviewActions {
  /** onTaken runs when the server took the decision. A double click is sent once. */
  decide: (
    pointId: string,
    request: DecisionRequest,
    onTaken?: (next: ReviewState) => void,
  ) => void;
  editPoint: (pointId: string, edit: PointEdit) => void;
  /** Says what an example should give. */
  setShouldBe: (exampleId: string, expected: Value) => void;
  /** Goes back to the first answer for it. */
  resetShouldBe: (exampleId: string) => void;
  /** Gives whether the server took it, so the next step can build on it. */
  edit: (edit: ReviewEdit) => Promise<boolean>;
  /** version: the one on screen when the person was asked. */
  close: (version: string, request: Omit<ApprovalRequest, 'version'>) => void;
  reopen: () => void;
  /** Compares with another commit of the base branch. */
  moveBase: (sha: string) => void;
  busy: boolean;
}

/** Everything the person changes in a review. */
export function useReviewActions(id: string): ReviewActions {
  const { mutate, mutateAsync, isPending } = useMutation(reviewMutation);
  const run = (send: () => Promise<ReviewState>) => mutate({ id, send });
  return {
    decide: (pointId, request, onTaken) => {
      const send = sendOnce(JSON.stringify([id, pointId, request]), () =>
        api.decide(id, pointId, request),
      );
      if (!send) return;
      const step = async () => {
        const next = await send();
        onTaken?.(next);
        return next;
      };
      mutate({ id, kind: 'decision', send: step });
    },
    editPoint: (pointId, edit) => run(() => api.editPoint(id, pointId, edit)),
    setShouldBe: (exampleId, expected) => run(() => api.editExample(id, exampleId, { expected })),
    resetShouldBe: (exampleId) => run(() => api.resetExample(id, exampleId)),
    edit: (edit) =>
      mutateAsync({ id, send: () => api.editReview(id, edit) }).then(
        () => true,
        () => false,
      ),
    close: (version, request) =>
      mutate({ id, kind: 'decision', send: () => api.settle(id, { ...request, version }) }),
    moveBase: (sha) => run(() => api.moveBase(id, { sha })),
    reopen: () => run(() => api.reopen(id)),
    busy: isPending,
  };
}
