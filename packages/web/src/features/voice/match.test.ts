import { describe, expect, it } from 'vitest';
import type { Action } from '../../plugins/types.ts';
import { matchAnswer, matchLocal } from './match.ts';

const action = (id: string, title: string, more: Partial<Action> = {}): Action => ({
  id,
  title,
  group: '',
  run: () => undefined,
  ...more,
});
const box = (id: string, title: string): Action => action(`go-${id}`, title, { boxId: id });
const actions = [
  action('floor-code', 'Show code floor', { phrases: ['Code floor'] }),
  action('zoom-out', 'Zoom out'),
  action('next-file', 'Next file to settle', { phrases: ['next file'] }),
  action('show-changes', 'Show the changes'),
  action('ok', 'OK billing', { phrases: ['mark this ok'] }),
  action('concern', 'Concern about billing', { phrases: ['add a concern ...'] }),
  action('hang-up', 'Hang up'),
  box('billing', 'billing'),
  box('usage', 'usage.ts'),
  box('userService', 'userService.ts'),
  box('a/index', 'index.ts'),
  box('b/index', 'index.ts'),
];
const idOf = (text: string) => matchLocal(text, actions)?.action.id ?? null;

describe('matchLocal', () => {
  it.each([
    ['Open billing.', 'go-billing'],
    ['go to the billing folder please', 'go-billing'],
    ['open usage', 'go-usage'],
    ['Show me user service', 'go-userService'],
    ['next file', 'next-file'],
    ['Show the changes', 'show-changes'],
    ['go to code floor', 'floor-code'],
    ['Mark this okay', 'ok'],
    ['zoom out', 'zoom-out'],
    ['Hang up!', 'hang-up'],
  ])('%s', (text, id) => expect(idOf(text)).toBe(id));

  it('passes on what comes after a phrase, as it was said', () => {
    const match = matchLocal('Add a concern: Prices are in the wrong currency', actions);
    expect(match?.action.id).toBe('concern');
    expect(match?.said).toBe('Prices are in the wrong currency');
  });

  it.each([
    'open index',
    'what does billing do',
    'is this okay',
    'do not mark this ok',
    'open',
    'show me the changes in billing',
  ])('leaves "%s" to the AI', (text) => expect(idOf(text)).toBeNull());
});

it('only takes a clear yes as yes', () => {
  expect(matchAnswer('Yes, confirm.')).toBe('yes');
  expect(matchAnswer('yes')).toBe('unclear');
  expect(matchAnswer('confirm')).toBe('unclear');
  expect(matchAnswer('yes confirm the price is wrong')).toBeNull();
  expect(matchAnswer('Cancel')).toBe('no');
});
