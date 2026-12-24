import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { RoomLeft } from './Field.tsx';

const shown = (length: number) =>
  renderToStaticMarkup(createElement(RoomLeft, { text: 'x'.repeat(length), max: 300 }));

it('counts only near the limit', () => {
  expect(shown(200)).toBe('');
  expect(shown(280)).toContain('20 characters left');
  expect(shown(300)).toContain('the limit of 300');
});
