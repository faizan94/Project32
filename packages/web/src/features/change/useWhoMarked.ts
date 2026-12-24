import type { ChangePoint, ReviewState } from '@p32/core';
import { useWorkspace } from '../../state/workspace.ts';
import { whoMarked } from './points.ts';

export function useWhoMarked(point: ChangePoint, state: ReviewState): 'person' | 'ai' | null {
  const { parts, review } = useWorkspace();
  return whoMarked(point, state, review?.diff.files ?? [], parts);
}
