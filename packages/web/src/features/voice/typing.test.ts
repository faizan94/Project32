import { afterEach, expect, it, vi } from 'vitest';
import { watchTyping } from './typing.ts';

class FakeElement {
  constructor(private readonly inside: string) {}
  closest = (selector: string) => (selector === this.inside ? this : null);
}
afterEach(() => void vi.unstubAllGlobals());

it('stays true in a dialog and ends on another part of the page', () => {
  const window = new EventTarget();
  vi.stubGlobal('window', window);
  vi.stubGlobal('Element', FakeElement);
  const seen: boolean[] = [];
  const stop = watchTyping((typing) => seen.push(typing));
  const go = (type: string, inside: string) => {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { value: new FakeElement(inside) });
    window.dispatchEvent(event);
  };
  go('focusin', '[data-call-input]');
  go('pointerdown', 'dialog');
  expect(seen).toEqual([true]);
  go('pointerdown', 'main');
  expect(seen).toEqual([true, false]);
  stop();
  go('focusin', '[data-call-input]');
  expect(seen).toHaveLength(2);
});
