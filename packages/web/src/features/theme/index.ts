import { SunMoon } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { ThemeButton, toggleTheme } from './ThemeButton.tsx';

const useThemeActions = (): Action[] => [
  {
    id: 'theme',
    title: 'Switch light and dark theme',
    group: 'App',
    keywords: 'toggle color mode',
    icon: SunMoon,
    run: toggleTheme,
  },
];

export const theme: Feature = {
  id: 'theme',
  parts: [{ id: 'theme-button', slot: 'top-right', order: 90, Component: ThemeButton }],
  useActions: useThemeActions,
};
