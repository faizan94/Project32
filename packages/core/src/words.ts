import type { Value } from './points.ts';

/** "a, b, c and 2 more", so a text stays short. */
export const named = (items: string[]): string =>
  items.slice(0, 3).join(', ') + (items.length > 3 ? ` and ${items.length - 3} more` : '');

/** "1 file", "3 files". */
export const counted = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

// The words for stored values. The same on screen, in the record and for the AI.
export const STATE_WORDS = {
  open: 'open',
  approved: 'signed off',
  rejected: 'needs changes',
} as const;
export const RESULT_WORDS = {
  passed: 'passed',
  failed: 'failed',
  'not tried': 'did not run',
} as const;
export const VERDICT_WORDS = {
  accepted: 'accepted',
  'sent back': 'needs changes',
  engineer: 'needs an engineer',
} as const;

/** What a worry of the AI is called. Only a serious one is a possible problem. */
export const doubtWord = ({ serious }: { serious?: boolean }): string =>
  serious ? 'Possible problem' : 'Doubt';

/** A value the way a person says it. */
export function valueText(value: Value): string {
  if (value === null) return 'nothing';
  if (value === '') return 'empty text';
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
}
