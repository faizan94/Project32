import type {
  ChangePoint,
  Example,
  Outcome,
  PointEvidence,
  PointVerdict,
  ReviewState,
} from '@p32/core';

// The demo change in the shapes of core, for tests.

export const point = (id: string, more: Partial<ChangePoint> = {}): ChangePoint => ({
  id,
  text: `Point ${id}`,
  kind: 'asked',
  files: [`${id}.ts`],
  worry: '',
  by: 'ai',
  ...more,
});

export const example = (id: string, pointId: string, more: Partial<Example> = {}): Example => ({
  id,
  pointId,
  sentence: 'Charge customers for what they use.',
  case: 'again',
  given: 'Month two, no use',
  measure: 'amount on the invoice, in cents',
  expected: 0,
  sameAsBefore: false,
  script: 'export default () => 300;',
  by: 'ai',
  at: '',
  ...more,
});

const run = (side: 'base' | 'head') => ({
  exampleId: 'x',
  side,
  version: 'v1',
  sha: '',
  at: '',
  ms: 1,
  output: '',
});

export const failed: Outcome = {
  result: 'failed',
  why: 'It should be 0. It is 300.',
  expected: 0,
  base: { ...run('base'), problem: 'did not exist' },
  head: { ...run('head'), actual: 300 },
};

export const passed: Outcome = { result: 'passed', why: '' };

export const decided = (
  verdict: PointVerdict,
  note = '',
): NonNullable<ChangePoint['decision']> => ({
  verdict,
  note,
  by: '',
  at: '',
  evidence: 'e1',
});

export const evidence = (of: ChangePoint, more: Partial<PointEvidence> = {}): PointEvidence => ({
  point: of,
  evidence: 'e1',
  files: [],
  examples: [],
  ...more,
});

export const standing = (more: Partial<ReviewState['standing']> = {}): ReviewState['standing'] => ({
  total: 3,
  accepted: 0,
  sentBack: 0,
  engineer: 0,
  open: [],
  stale: [],
  notCovered: [],
  passed: 0,
  failed: 0,
  notTried: 0,
  unchecked: [],
  canSign: false,
  ...more,
});

export const stateOf = (
  points: ChangePoint[] | undefined,
  { review, ...more }: Partial<Omit<ReviewState, 'review'>> & { review?: object } = {},
): ReviewState => ({
  review: {
    schema: 1,
    id: 'r1',
    title: 'Pay per use',
    intent: 'Charge customers for what they use.',
    base: { ref: 'main', sha: 'a' },
    head: { ref: 'work', sha: 'b' },
    author: 'Ada',
    createdAt: '',
    files: {},
    log: [],
    ...(points && { points }),
    ...review,
  },
  version: 'v1',
  evidence: Object.fromEntries((points ?? []).map(({ id }) => [id, 'e1'])),
  outcomes: {},
  needsEngineer: [],
  outOfDate: [],
  reopened: {},
  standing: standing({ total: points?.length ?? 0, open: (points ?? []).map(({ id }) => id) }),
  gaps: '',
  fingerprints: {},
  movedOn: false,
  warnings: [],
  recordPath: '',
  ...more,
});
