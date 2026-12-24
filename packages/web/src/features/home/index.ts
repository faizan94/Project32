import { House } from 'lucide-react';
import { useMemo } from 'react';
import type { Action, Feature, Marks } from '../../plugins/types.ts';
import { openReview, usePlace } from '../../state/place.ts';
import { HomeList } from './HomeList.tsx';
import { useHome } from './store.ts';

/** Lights the parts of the picked change, until the person selects a box. */
function useHomeMarks(): Marks {
  const isHome = usePlace(
    (place) => place.floor === 'business' && place.reviewId === null && place.selection === null,
  );
  const { picked } = useHome();
  return useMemo(
    () => ({ signs: {}, ...(isHome && picked?.partIds ? { highlight: picked.partIds } : {}) }),
    [isHome, picked],
  );
}

const useHomeActions = (): Action[] => [
  {
    id: 'home',
    title: 'Go Home',
    group: 'App',
    keywords: 'start needs you list back',
    icon: House,
    phrases: ['home', 'what needs me'],
    run: () => openReview(null),
  },
];

export const home: Feature = {
  id: 'home',
  parts: [{ id: 'home-list', slot: 'home', Component: HomeList }],
  useActions: useHomeActions,
  useMarks: useHomeMarks,
};
