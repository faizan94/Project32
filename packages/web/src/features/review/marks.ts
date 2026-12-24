import {
  type Box,
  changedFilesUnder,
  type DriftFinding,
  type SettleState,
  settleState,
} from '@p32/core';
import { CircleAlert, CircleCheck, CircleDashed, CircleHelp, History, Unplug } from 'lucide-react';
import { useMemo } from 'react';
import type { Mark, Marks } from '../../plugins/types.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { useDrift } from './drift.ts';
import { findingsFor, settleLabel } from './review.ts';

export const settleMarks: Record<Exclude<SettleState, 'none'>, Omit<Mark, 'id' | 'label'>> = {
  open: { icon: CircleDashed, tone: 'neutral' },
  stale: { icon: History, tone: 'changed' },
  concern: { icon: CircleAlert, tone: 'removed' },
  ok: { icon: CircleCheck, tone: 'added' },
};

export const fitMarks: Record<Exclude<DriftFinding['fit'], 'fits'>, Mark> = {
  beyond: { id: 'fit', label: 'Goes beyond the intent', icon: Unplug, tone: 'removed' },
  unclear: { id: 'fit', label: 'Unclear if it fits the intent', icon: CircleHelp, tone: 'changed' },
};

export function useReviewMarks(boxes: Box[]): Marks {
  const { review, index } = useWorkspace();
  const { data: drift } = useDrift(review?.state.review.id ?? '');
  return useMemo(() => {
    const signs: Marks['signs'] = {};
    if (!review) return { signs };
    const { diff, state } = review;
    for (const box of boxes) {
      if (!diff.boxes[box.id]) continue;
      const paths = changedFilesUnder(diff, index, box.id).map((file) => file.path);
      const settled = settleState(paths, state.review, state.progress);
      const worst = findingsFor(drift?.findings ?? [], paths)[0];
      const marks: Mark[] = [];
      if (worst && worst.fit !== 'fits') marks.push(fitMarks[worst.fit]);
      if (settled !== 'none')
        marks.push({ id: 'settle', label: settleLabel[settled], ...settleMarks[settled] });
      signs[box.id] = marks;
    }
    return { signs };
  }, [boxes, review, index, drift]);
}
