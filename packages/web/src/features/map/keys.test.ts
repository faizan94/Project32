import { expect, it } from 'vitest';
import { isBoxKey } from './keys.ts';

it('takes only the keys a box uses, so Escape, Backspace and Ctrl+K still work', () => {
  expect(['Enter', ' ', 'ArrowUp', 'ArrowLeft'].every(isBoxKey)).toBe(true);
  expect(['Escape', 'Backspace', 'k', 'Tab'].some(isBoxKey)).toBe(false);
});
