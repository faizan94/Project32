import { expect, it } from 'vitest';
import { point, standing, stateOf } from './fixtures.ts';
import { decisionMark } from './marks.ts';

it('asks to look again when the evidence changed after the decision', () => {
  const decision = { verdict: 'accepted', note: '', by: '', at: '', evidence: 'e1' } as const;
  const decided = point('a', { decision });
  const label = (open: string[]) =>
    decisionMark(decided, stateOf([decided], { standing: standing({ open }) }))?.label;
  expect(label([])).toBe('Accepted');
  expect(label(['a'])).toBe('Look again');
  expect(decisionMark(point('b'), stateOf([point('b')]))).toBeNull();
});
