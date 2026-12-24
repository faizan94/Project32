import { useSyncExternalStore } from 'react';
import { useSettings } from './settings.ts';
import { useTarget } from './workspace.ts';

/** Same width as the xl breakpoint of the styles. */
const query = window.matchMedia('(width < 80rem)');

function subscribe(onChange: () => void): () => void {
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** In a narrow window the inspector lies over the map instead of next to it. */
export const useIsNarrow = (): boolean => useSyncExternalStore(subscribe, () => query.matches);

export const INSPECTOR_MIN = 340;
/** Kept free next to the inspector in a narrow window: the list of changes and a piece of map. */
const KEEP_FREE = 560;

export function useInspectorWidth(): number {
  const width = useSettings((settings) => settings.inspectorWidth);
  const narrow = useIsNarrow();
  return narrow ? Math.max(INSPECTOR_MIN, Math.min(width, window.innerWidth - KEEP_FREE)) : width;
}

/** How much of the map's right side the inspector covers. */
export function useCoveredWidth(): number {
  const narrow = useIsNarrow();
  const width = useInspectorWidth();
  const isOpen = useTarget() !== null;
  return narrow && isOpen ? width : 0;
}
