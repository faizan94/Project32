import { describe, expect, it } from 'vitest';
import { ago, fileName, plural, shortNumber, shortSha } from './format.ts';

describe('format', () => {
  it('shortens numbers', () => {
    expect([0, 999, 1000, 3400, 44000].map(shortNumber)).toEqual(['0', '999', '1k', '3.4k', '44k']);
  });
  it('counts with the right word', () => {
    expect(plural(1, 'file')).toBe('1 file');
    expect(plural(2, 'file')).toBe('2 files');
  });
  it('shortens only real hashes', () => {
    expect(shortSha('0123456789abcdef0123')).toBe('01234567');
    expect(shortSha('0123456789abcdef0123 plus uncommitted files')).toBe(
      '01234567 plus uncommitted files',
    );
    expect(shortSha('WORKTREE')).toBe('WORKTREE');
  });
  it('takes the last part of a path', () => {
    expect(fileName('a/b/c.ts')).toBe('c.ts');
    expect(fileName('c.ts')).toBe('c.ts');
  });
});

it('says how long ago something was', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const at = (minutes: number) => ago(new Date(now - minutes * 60_000).toISOString(), now);
  expect([0.5, 5, 90, 26 * 60, 3 * 24 * 60].map(at)).toEqual([
    'just now',
    '5 minutes ago',
    '1 hour ago',
    'yesterday',
    '3 days ago',
  ]);
  expect(at(-10)).toBe('just now');
});
