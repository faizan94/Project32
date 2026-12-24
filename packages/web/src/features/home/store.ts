import { useMemo } from 'react';
import { create } from 'zustand';
import { useReviews } from '../../api/queries.ts';
import { homeLists, pickedOf } from './reviews.ts';

export const usePicked = create<{ id: string | null }>(() => ({ id: null }));

/** The changes on Home and the picked one. lists is undefined until they are read. */
export function useHome() {
  const { data, error, refetch } = useReviews();
  const pickedId = usePicked((state) => state.id);
  return useMemo(() => {
    const lists = data && homeLists(data);
    return { lists, picked: lists && pickedOf(lists, pickedId), error, refetch };
  }, [data, pickedId, error, refetch]);
}
