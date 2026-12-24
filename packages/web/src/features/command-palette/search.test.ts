import { describe, expect, it } from 'vitest';
import type { Action } from '../../plugins/types.ts';
import { searchActions } from './search.ts';

const action = (title: string, group = 'Go to', keywords = ''): Action => ({
  id: title,
  title,
  group,
  keywords,
  run: () => undefined,
});
const actions = [
  action('Observer', 'Go to', 'src/server/observer.ts'),
  action('server', 'Go to', 'packages/server'),
  action('Start review', 'Review'),
  action('Switch light and dark theme', 'App', 'toggle'),
];
const titles = (text: string) => searchActions(actions, text).map((found) => found.title);

describe('searchActions', () => {
  it('puts an exact word first', () => {
    expect(titles('server')).toEqual(['server', 'Observer']);
  });
  it('understands spoken text', () => {
    expect(titles('Go to the server.')[0]).toBe('server');
    expect(titles('Please start review')).toEqual(['Start review']);
  });
  it('needs every word to match', () => {
    expect(titles('dark review')).toEqual([]);
    expect(titles('toggle theme')).toEqual(['Switch light and dark theme']);
  });
  it('shows everything for an empty text', () => {
    expect(titles('')).toHaveLength(4);
  });
});
