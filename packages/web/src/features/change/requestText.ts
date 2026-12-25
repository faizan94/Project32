import { storageKey } from '../../state/storageKey.ts';

// What the person typed in the start window, kept in this browser until a review starts with it.
// One entry for each project, so two tabs on two projects never overwrite each other.

const keyOf = (root: string): string => `${storageKey('request')}:${root}`;

export function keptRequest(root: string): string {
  try {
    return localStorage.getItem(keyOf(root)) ?? '';
  } catch {
    return '';
  }
}

export function keepRequest(root: string, text: string): void {
  try {
    if (text) localStorage.setItem(keyOf(root), text);
    else localStorage.removeItem(keyOf(root));
  } catch {
    // A browser that keeps nothing must still let the person type.
  }
}
