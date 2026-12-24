import { expect, it } from 'vitest';
import { isAllSeen, markDrawn, markParts, useDrawn } from './drawn.ts';

const drawn = () => {
  const found = useDrawn.getState()['r|a.ts'];
  if (!found) throw new Error('not drawn');
  return found;
};

it('counts parts per version of the code', () => {
  markDrawn('r|a.ts', { fingerprint: 'v1', total: 3, locked: false });
  markParts('r|a.ts', 'v1', [0, 1]);
  expect(isAllSeen(drawn())).toBe(false);
  // Opened again, for example after another tab.
  markDrawn('r|a.ts', { fingerprint: 'v1', total: 3, locked: false });
  markParts('r|a.ts', 'v1', [2]);
  expect(isAllSeen(drawn())).toBe(true);
  markDrawn('r|a.ts', { fingerprint: 'v2', total: 3, locked: false });
  expect(drawn().seen.size).toBe(0);
  // A late message about the old version does not count.
  markParts('r|a.ts', 'v1', [0, 1, 2]);
  expect(isAllSeen(drawn())).toBe(false);
});

it('is seen at once without text to show, but never when the file is locked', () => {
  markDrawn('r|a.ts', { fingerprint: 'v1', total: 0, locked: false });
  expect(isAllSeen(drawn())).toBe(true);
  markDrawn('r|a.ts', { fingerprint: 'v1', total: 0, locked: true });
  expect(isAllSeen(drawn())).toBe(false);
});
