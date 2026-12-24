import { type FileChange, indexMap, type MapDiff, type MapDoc, type ReviewState } from '@p32/core';
import { QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, expect, it, vi } from 'vitest';
import type * as Queries from '../../api/queries.ts';
import type * as WorkspaceState from '../../state/workspace.ts';
import { stubWindow } from '../../test/window.ts';
import type * as Commands from './commands.ts';
import type * as Screen from './ChangeScreen.tsx';
import { evidence, example, failed, point, stateOf } from './fixtures.ts';

vi.mock('../../state/narrow.ts', () => ({ useIsNarrow: () => false }));

let screen: typeof Screen;
let queries: typeof Queries;
let workspace: typeof WorkspaceState;
let commands: typeof Commands;
beforeAll(async () => {
  stubWindow();
  vi.stubGlobal('document', {});
  screen = await import('./ChangeScreen.tsx');
  queries = await import('../../api/queries.ts');
  workspace = await import('../../state/workspace.ts');
  commands = await import('./commands.ts');
});

const files: FileChange[] = [
  { path: 'a.ts', status: 'modified', additions: 1, deletions: 0, binary: false },
];
const map: MapDoc = { schema: 1, boxes: [], lines: [] };

function inChange(state: ReviewState, Part: () => React.ReactNode): string {
  const { queryClient, keys } = queries;
  queryClient.setQueryData(keys.review('r1'), state);
  const diff = { map, files, boxes: {}, lines: {} } as unknown as MapDiff;
  const value: WorkspaceState.WorkspaceState = {
    status: 'ready',
    workspace: {
      map,
      index: indexMap(map),
      parts: [],
      review: { state, diff, changed: new Map(), version: 'v' },
    } as unknown as WorkspaceState.Workspace,
  };
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(workspace.WorkspaceContext, { value }, createElement(Part)),
    ),
  );
}

const approval = { verdict: 'approved', by: 'Ada', at: '', headSha: 'b', note: '', files };

it('shows the record of an old closed review that has no points', () => {
  const { queryClient, keys } = queries;
  queryClient.setQueryData(keys.record('r1'), { markdown: 'Signed long ago' });
  const html = inChange(stateOf(undefined, { review: { approval } }), screen.ChangeScreen);
  expect(html).toContain('Signed long ago');
  expect(html).toContain('Signed by Ada');
  expect(html).not.toContain('Check this change');
});

it('offers to check an open review without points, and lists its files', () => {
  const html = inChange(stateOf(undefined), screen.ChangeScreen);
  expect(html).toContain('Not checked yet');
  expect(html).toContain('Not covered');
  expect(html).toContain('a.ts');
});

const a = point('a', { worry: 'Month two may be billed again.' });
const withEvidence = (state: ReviewState, more: Parameters<typeof evidence>[1]) => {
  const { queryClient, keys } = queries;
  queryClient.setQueryData([...keys.evidence('r1'), 'a', 'e1'], evidence(a, more));
  return inChange(state, screen.ChangeScreen);
};

it('shows right, before and now, and the worry as a guess', () => {
  const html = withEvidence(stateOf([a]), {
    examples: [{ example: example('x', 'a'), outcome: failed }],
  });
  for (const text of ['did not exist', '300', 'Failed', 'AI guess', 'Month two may be billed'])
    expect(html).toContain(text);
  expect(html).toContain('1 point to decide');
});

it('offers both answers of the AI, and picks none', () => {
  const unsure = example('x', 'a', { expected: 300, blind: 0 });
  const html = withEvidence(stateOf([a]), {
    examples: [{ example: unsure, outcome: { result: 'not tried', why: 'Two answers.' } }],
  });
  expect(html).toContain('>300</button>');
  expect(html).toContain('>0</button>');
  expect(html).toContain('not decided');
});

it('does not show old evidence when the code changed', () => {
  const html = withEvidence(stateOf([a], { evidence: { a: 'e2' } }), {
    examples: [{ example: example('x', 'a'), outcome: failed }],
  });
  expect(html).toContain('Reading this point');
  expect(html).not.toContain('Failed');
});

it('says that nobody checked a point without examples', () =>
  expect(withEvidence(stateOf([a]), {})).toContain('Nobody checked this.'));

it('says so when the AI read a file only in part, or wrote for an earlier version', () => {
  const partly = point('a', { partlyRead: ['a.ts'] });
  const stale = { ...stateOf([a]).standing, stale: ['a'] };
  const html = withEvidence(stateOf([partly], { standing: stale }), {});
  expect(html).toContain('The AI read only part of: a.ts');
  expect(html).toContain('for an earlier version');
});

it('offers both the new and the old state when the base moved', () => {
  const html = inChange(stateOf([a], { baseMoved: { from: 'a', to: 'c' } }), screen.ChangeScreen);
  expect(html).toContain('Compare with the new state');
  expect(html).toContain('Stay with the old state');
});

it('lets neither the AI nor a talk decide, run or sign', () => {
  let list: ReturnType<typeof commands.useChangeCommands> = [];
  inChange(
    stateOf([a], {
      review: { examples: [example('x', 'a')] },
      standing: { ...stateOf([a]).standing, open: [], canSign: true },
    }),
    () => {
      list = commands.useChangeCommands();
      return null;
    },
  );
  const wanted = [
    'accept-point',
    'send-back-point',
    'engineer-point',
    'run-examples',
    'sign',
    'send-back-change',
  ];
  for (const id of wanted) {
    const action = list.find((item) => item.id === id);
    // The server drops danger. A strict command only starts by a phrase, and these have none.
    expect(action, id).toMatchObject({ strict: true, danger: true });
    expect(action?.phrases, id).toBeUndefined();
  }
});
