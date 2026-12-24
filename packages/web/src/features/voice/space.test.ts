import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { holdWithSpace } from './space.ts';

/** Stands in for a part of the page. */
class FakeElement {
  constructor(private readonly isField: boolean) {}
  closest = () => (this.isField ? this : null);
}
const page = new FakeElement(false);
const field = new FakeElement(true);

let window: EventTarget;
beforeEach(() => {
  window = new EventTarget();
  vi.stubGlobal('window', window);
  vi.stubGlobal('Element', FakeElement);
});
afterEach(() => void vi.unstubAllGlobals());

function press(type: string, target: FakeElement, more = {}): Event {
  const event = new Event(type, { cancelable: true });
  Object.defineProperty(event, 'target', { value: target });
  window.dispatchEvent(Object.assign(event, { code: 'Space', ...more }));
  return event;
}
const start = () => {
  const call = { hold: vi.fn(), release: vi.fn() };
  return { ...call, stop: holdWithSpace(call) };
};

it('talks while Space is down, and does not press a focused button', () => {
  const { hold, release } = start();
  expect(press('keydown', page).defaultPrevented).toBe(true);
  press('keydown', page, { repeat: true });
  expect(hold).toHaveBeenCalledOnce();
  expect(release).not.toHaveBeenCalled();
  expect(press('keyup', page).defaultPrevented).toBe(true);
  expect(release).toHaveBeenCalledOnce();
});

it('leaves Space alone in a text field and with other keys', () => {
  const { hold, release } = start();
  expect(press('keydown', field).defaultPrevented).toBe(false);
  press('keyup', field);
  press('keydown', page, { ctrlKey: true });
  expect(hold).not.toHaveBeenCalled();
  expect(release).not.toHaveBeenCalled();
});

it('stops when the window loses focus, and after the call', () => {
  const { hold, release, stop } = start();
  press('keydown', page);
  window.dispatchEvent(new Event('blur'));
  expect(release).toHaveBeenCalledOnce();
  stop();
  press('keydown', page);
  expect(hold).toHaveBeenCalledOnce();
});
