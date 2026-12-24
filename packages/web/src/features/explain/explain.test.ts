import type { ReviewState } from '@p32/core';
import { beforeAll, expect, it } from 'vitest';
import type { CurrentReview } from '../../state/workspace.ts';
import type * as Workspace from '../../state/workspace.ts';
import { stubWindow } from '../../test/window.ts';
import type * as Explain from './explain.ts';

let explain: typeof Explain;
let workspace: typeof Workspace;
beforeAll(async () => {
  stubWindow();
  explain = await import('./explain.ts');
  workspace = await import('../../state/workspace.ts');
});

const keyFor = (fingerprint: string, intent: string) => {
  const state = {
    review: { id: 'r', intent },
    fingerprints: { 'a.ts': fingerprint },
  } as unknown as ReviewState;
  const review = { state, version: workspace.versionOf(state) } as CurrentReview;
  return explain.explainKey({ boxId: 'a', mode: 'explain', review });
};

it('does not show an old answer after the code or the intent changed', () => {
  expect(keyFor('v1', 'faster')).toBe(keyFor('v1', 'faster'));
  expect(keyFor('v2', 'faster')).not.toBe(keyFor('v1', 'faster'));
  expect(keyFor('v1', 'safer')).not.toBe(keyFor('v1', 'faster'));
});
