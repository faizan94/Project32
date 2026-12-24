import {
  type ChangePoint,
  type DecisionRequest,
  ownValue,
  type PointEvidence,
  type PointVerdict,
  type ReviewState,
} from '@p32/core';
import { useMemo } from 'react';
import { errorText } from '../../api/client.ts';
import { useEvidence } from '../../api/queries.ts';
import { toast } from '../../design/toast.tsx';
import { go, usePlace } from '../../state/place.ts';
import { nextOpen, orderedPoints, pickPoint, whyNoDecision, withDecision } from './points.ts';
import { askNote } from './questions.ts';
import type { ReviewActions } from './useReviewActions.ts';

export interface CurrentPoint {
  /** All points, in the order of the screen. */
  points: ChangePoint[];
  point: ChangePoint | undefined;
  /** What is on screen for this point, when it is the evidence that counts now. */
  shown: PointEvidence | undefined;
  error: string;
  retry: () => void;
  /** Why this decision cannot be made now, or ''. */
  blocked: (verdict: PointVerdict) => string;
  decide: (verdict: PointVerdict) => Promise<void>;
  /** Takes the decision on this point back. */
  undo: () => void;
}

const TAKEN: Record<PointVerdict, string> = {
  accepted: 'Accepted.',
  'sent back': 'Sent back.',
  engineer: 'Waits for an engineer.',
};

/** The open point with its evidence, and the only way to decide on it. */
export function useCurrentPoint(
  state: ReviewState | undefined,
  actions: ReviewActions,
): CurrentPoint {
  const reviewId = state?.review.id ?? '';
  const points = useMemo(() => (state ? orderedPoints(state) : []), [state]);
  const wanted = usePlace((place) => place.pointId);
  const ids = points.map((point) => point.id);
  const id = pickPoint(ids, wanted, state?.standing.open ?? []);
  const point = points.find((item) => item.id === id);
  const { data, error, refetch } = useEvidence(
    reviewId,
    id,
    state && id !== null ? ownValue(state.evidence, id) : undefined,
  );
  const shown = data && point && data.point.id === id ? withDecision(data, point) : undefined;
  const blocked = (verdict: PointVerdict) =>
    state ? whyNoDecision(verdict, shown, state) : 'No change is open.';

  return {
    points,
    point,
    shown,
    error: error ? errorText(error) : '',
    retry: () => void refetch(),
    blocked,
    decide: async (verdict) => {
      const reason = blocked(verdict);
      if (reason || !shown || !point) return toast(reason, 'changed');
      const note = await askNote(verdict, shown);
      if (note === null) return;
      const before = point.decision;
      // A decision from before comes back only when it was made on the same evidence.
      const back: DecisionRequest =
        before?.evidence === shown.evidence ? before : { verdict: null, note: '' };
      // The hash of what was on screen, also when the code changed while the person wrote a note.
      const request = { verdict, note, evidence: shown.evidence };
      actions.decide(point.id, request, (next) => {
        const to = nextOpen(ids, point.id, next.standing.open);
        // The person may have gone somewhere else already.
        const place = usePlace.getState();
        const isHere = place.reviewId === reviewId && (place.pointId ?? point.id) === point.id;
        if (isHere && to !== null) go({ pointId: to });
        toast(TAKEN[verdict], 'neutral', {
          label: 'Undo',
          run: () =>
            actions.decide(
              point.id,
              {
                verdict: back.verdict,
                note: back.note,
                ...(back.evidence && { evidence: back.evidence }),
              },
              () => {
                if (usePlace.getState().reviewId === reviewId) go({ pointId: point.id });
              },
            ),
        });
      });
    },
    undo: () => {
      if (point) actions.decide(point.id, { verdict: null, note: '' });
    },
  };
}
