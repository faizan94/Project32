import { expect, it } from 'vitest';
import { decided, point, standing, stateOf } from './fixtures.ts';
import { decisionMark } from './marks.ts';

it('asks to look again when the evidence changed after the decision', () => {
  const decision = decided('accepted');
  const done = point('a', { decision });
  const label = (open: string[]) =>
    decisionMark(done, stateOf([done], { standing: standing({ open }) }))?.label;
  expect(label([])).toBe('Accepted');
  expect(label(['a'])).toBe('Look again');
  expect(decisionMark(point('b'), stateOf([point('b')]))).toBeNull();
});
