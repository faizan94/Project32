import { useSyncExternalStore } from 'react';

/** The rough shape of the map area. A layout depends on this, never on the exact size. */
export type Shape = 'wide' | 'square' | 'tall';

/** The bars at the top and the bottom, and the list next to the map. */
const BARS = 104;
const LIST = 360;

export function shapeOf(width: number, height: number): Shape {
  const ratio = width / Math.max(1, height);
  if (ratio >= 1.2) return 'wide';
  return ratio >= 0.8 ? 'square' : 'tall';
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

/**
 * Comes from the window and not from the map area itself, so opening the inspector does not move
 * boxes around.
 */
export const useShape = (): Shape =>
  useSyncExternalStore(subscribe, () =>
    shapeOf(window.innerWidth - LIST, window.innerHeight - BARS),
  );
