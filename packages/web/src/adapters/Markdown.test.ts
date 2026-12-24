import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Markdown } from './Markdown.tsx';

it('loads no image, because its address can carry code to another server', () => {
  const text = '![chart](https://example.test/?d=secret)\n\n<img src="https://example.test/b">';
  const html = renderToStaticMarkup(createElement(Markdown, { text }));
  expect(html).not.toMatch(/<img|<link/);
  expect(html).toContain('[image: chart]');
});
