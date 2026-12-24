import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { foldRows, lineDiff, toSections } from './lineDiff.ts';
import { drawSections } from './PatchView.tsx';

const base = Array.from({ length: 60 }, (_, i) => `line ${i}`);
const blocksFor = (at: number) =>
  drawSections(
    toSections(foldRows(lineDiff(base.join('\n'), base.with(at, 'NEW').join('\n')))),
    () => undefined,
  );

it('always shows changed lines and folds only unchanged ones', () => {
  const html = renderToStaticMarkup(createElement(Fragment, null, blocksFor(30)));
  expect(html).toContain('NEW');
  expect(html).toContain('Show 27 unchanged lines');
  expect(html).not.toContain('line 1<');
});

it('never gives a changed part the folded state of an unchanged one', () => {
  // The first block is folded in one diff and changed in the other, at the same place in the list.
  const [folded] = blocksFor(50);
  const [changed] = blocksFor(0);
  expect(folded?.key).toBe(changed?.key);
  expect(folded?.type).not.toBe(changed?.type);
});
