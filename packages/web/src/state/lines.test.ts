import { lineId } from '@p32/core';
import { expect, it } from 'vitest';
import { parseLineId } from './lines.ts';

it('reads back what lineId wrote', () => {
  expect(parseLineId(lineId('group:a/b', 'file:c.ts', 'link'))).toEqual({
    kind: 'link',
    from: 'group:a/b',
    to: 'file:c.ts',
  });
  expect(parseLineId('nothing')).toBeNull();
});
