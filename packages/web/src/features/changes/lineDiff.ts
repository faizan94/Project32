import { diffLines } from 'diff';

/** Our interface to the diff library. Only this file knows it. */
export interface DiffRow {
  kind: 'same' | 'added' | 'removed';
  text: string;
  /** Line number before the change, from 1. */
  before?: number;
  /** Line number after the change, from 1. */
  after?: number;
}

export type DiffBlock = { kind: 'rows'; rows: DiffRow[] } | { kind: 'hidden'; rows: DiffRow[] };

/** Very different files take too long to compare. Then all lines count as replaced. */
const TIMEOUT_MS = 2000;

const splitLines = (text: string): string[] => {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

export function lineDiff(before: string, after: string): DiffRow[] {
  const parts = diffLines(before, after, { timeout: TIMEOUT_MS }) ?? [
    { value: before, removed: true, added: false },
    { value: after, removed: false, added: true },
  ];
  const rows: DiffRow[] = [];
  let beforeNo = 1;
  let afterNo = 1;
  for (const part of parts) {
    for (const text of splitLines(part.value)) {
      if (part.added) rows.push({ kind: 'added', text, after: afterNo++ });
      else if (part.removed) rows.push({ kind: 'removed', text, before: beforeNo++ });
      else rows.push({ kind: 'same', text, before: beforeNo++, after: afterNo++ });
    }
  }
  return rows;
}

/** Hides long unchanged parts, but keeps a few lines around each change. */
export function foldRows(rows: DiffRow[], context = 3): DiffBlock[] {
  const keep = new Uint8Array(rows.length);
  rows.forEach((row, i) => {
    if (row.kind !== 'same') keep.fill(1, Math.max(0, i - context), i + context + 1);
  });
  const blocks: DiffBlock[] = [];
  rows.forEach((row, i) => {
    const kind = keep[i] ? 'rows' : 'hidden';
    const last = blocks.at(-1);
    if (last?.kind === kind) last.rows.push(row);
    else blocks.push({ kind, rows: [row] });
  });
  return blocks;
}
