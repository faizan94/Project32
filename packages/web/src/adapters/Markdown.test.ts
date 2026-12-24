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

it('makes only known file names clickable, with their line number', () => {
  const files = ['src/a/roles.ts', 'src/a/index.ts', 'src/b/index.ts'];
  const text =
    'See src/a/roles.ts:2-3, `roles.ts`, index.ts, src/b/index.ts. Not my-roles.ts or roles.tsx.';
  const html = renderToStaticMarkup(createElement(Markdown, { text, files }));
  const found = [...html.matchAll(/<button[^>]*data-file="([^"]*)"[^>]*>(.*?)<\/button>/g)];
  expect(found.map(([, path, label]) => [path, label])).toEqual([
    ['src/a/roles.ts', 'src/a/roles.ts:2-3'],
    ['src/a/roles.ts', 'roles.ts'],
    ['src/b/index.ts', 'src/b/index.ts'],
  ]);
  expect(html).toContain('type="button"');
});
