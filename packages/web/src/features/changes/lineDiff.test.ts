import { describe, expect, it } from 'vitest';
import { foldRows, lineDiff, toSections } from './lineDiff.ts';

describe('lineDiff', () => {
  it('numbers lines on both sides', () => {
    expect(lineDiff('a\nb\nc\n', 'a\nx\nc\n')).toEqual([
      { kind: 'same', text: 'a', before: 1, after: 1 },
      { kind: 'removed', text: 'b', before: 2 },
      { kind: 'added', text: 'x', after: 2 },
      { kind: 'same', text: 'c', before: 3, after: 3 },
    ]);
  });
  it('keeps empty lines', () => {
    expect(lineDiff('', 'a\n\nb').map((row) => row.text)).toEqual(['a', '', 'b']);
  });
  it('gives nothing for equal empty files', () => {
    expect(lineDiff('', '')).toEqual([]);
  });
});

describe('foldRows', () => {
  it('hides unchanged lines far from a change and loses none', () => {
    const before = Array.from({ length: 20 }, (_, i) => `line ${i}`);
    const after = before.with(10, 'new');
    const rows = lineDiff(before.join('\n'), after.join('\n'));
    const blocks = foldRows(rows);
    expect(blocks.map((block) => [block.kind, block.rows.length])).toEqual([
      ['hidden', 7],
      ['rows', 8],
      ['hidden', 6],
    ]);
    expect(blocks.flatMap((block) => block.rows)).toEqual(rows);
  });
});

it('cuts long changes into numbered parts and loses no line', () => {
  const rows = lineDiff('', Array.from({ length: 30 }, (_, i) => `new ${i}`).join('\n'));
  const sections = toSections(foldRows(rows));
  expect(sections.map((section) => section.rows.length)).toEqual([12, 12, 6]);
  expect(sections.flatMap((section) => ('part' in section ? [section.part] : []))).toEqual([
    0, 1, 2,
  ]);
  expect(sections.flatMap((section) => section.rows)).toEqual(rows);
});

it('numbers changes on both sides of a fold', () => {
  const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`);
  const after = lines.with(5, 'A').with(30, 'B');
  const sections = toSections(foldRows(lineDiff(lines.join('\n'), after.join('\n'))));
  expect(sections.map((section) => section.kind).join(' ')).toBe(
    'hidden same changed same hidden same changed same hidden',
  );
});
