import { House } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { openReview } from '../../state/place.ts';
import { HomeButton } from './HomeButton.tsx';
import { HomeList } from './HomeList.tsx';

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
  parts: [
    { id: 'home-button', slot: 'top-left', Component: HomeButton },
    { id: 'home-list', slot: 'home', Component: HomeList },
  ],
  useActions: useHomeActions,
};
