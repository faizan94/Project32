import { describe, expect, it } from 'vitest';
import { foldRows, lineDiff } from './lineDiff.ts';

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
