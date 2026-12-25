import { beforeAll, describe, expect, it } from 'vitest';
import { stubWindow } from '../../test/window.ts';
import type * as Keys from './useChangeKeys.ts';

let keyStep: typeof Keys.keyStep;
beforeAll(async () => {
  stubWindow();
  ({ keyStep } = await import('./useChangeKeys.ts'));
});

const press = (key: string, more: Partial<Parameters<typeof Keys.keyStep>[0]> = {}) =>
  keyStep({ key, repeat: false, withModifier: false, isTyping: false, inside: null, ...more });

describe('keys of the change page', () => {
  it('move, decide and show the code', () => {
    expect(press('ArrowDown')).toEqual({ do: 'move', by: 1 });
    expect(press('a')).toEqual({ do: 'decide', verdict: 'accepted' });
    expect(press('N')).toEqual({ do: 'decide', verdict: 'sent back' });
    expect(press('e')).toEqual({ do: 'decide', verdict: 'engineer' });
    expect(press('c')).toEqual({ do: 'code' });
    expect(press('Enter', { inside: 'points' })).toEqual({ do: 'read' });
  });
  it('do nothing while the person types, or with Ctrl', () => {
    for (const key of ['a', 'n', 'e', 'c', 'ArrowDown', 'Escape']) {
      expect(press(key, { isTyping: true })).toBeNull();
      expect(press(key, { withModifier: true })).toBeNull();
    }
  });
  it('decide once when the key is held down', () =>
    expect(press('a', { repeat: true })).toBeNull());
  it('leave a focused button and the scrolling alone', () => {
    expect(press('Enter', { inside: 'evidence' })).toBeNull();
    expect(press('ArrowDown', { inside: 'evidence' })).toBeNull();
  });
  it('have none for the end of a review', () => expect(press('s')).toBeNull());
});
