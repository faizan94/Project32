import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeWithEscape } from './escape.ts';
import { useCall } from './store.ts';

class FakeElement {
  blur = vi.fn();
  constructor(private readonly inside: string) {}
  closest = (selector: string) => (selector === this.inside ? this : null);
}

let page: EventTarget;
let dialog: object | null;
let stop: () => void;
const screen = vi.fn();
beforeEach(() => {
  page = new EventTarget();
  dialog = null;
  screen.mockReset();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', { querySelector: () => dialog });
  vi.stubGlobal('HTMLElement', FakeElement);
  useCall.setState({ on: false });
  stop = closeWithEscape();
  page.addEventListener('keydown', screen);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

function press(target: FakeElement, key = 'Escape'): Event {
  const event = new Event('keydown', { cancelable: true });
  Object.defineProperty(event, 'key', { value: key });
  Object.defineProperty(event, 'target', { value: target });
  page.dispatchEvent(event);
  return event;
}

it('closes the answer, then leaves the ask bar, and only then reaches the page', () => {
  const bar = new FakeElement('[data-talk]');
  useCall.setState({ on: true });
  press(bar);
  expect(useCall.getState().on).toBe(false);
  expect(bar.blur).not.toHaveBeenCalled();
  press(bar);
  expect(bar.blur).toHaveBeenCalledOnce();
  expect(screen).not.toHaveBeenCalled();
  press(new FakeElement('main'));
  expect(screen).toHaveBeenCalledOnce();
});

it('closes an open answer from anywhere on the page', () => {
  useCall.setState({ on: true });
  press(new FakeElement('main'));
  expect(useCall.getState().on).toBe(false);
  expect(screen).not.toHaveBeenCalled();
});

it('lets a dialog in front close first, unless the person is in the talk', () => {
  useCall.setState({ on: true });
  dialog = {};
  expect(press(new FakeElement('dialog')).defaultPrevented).toBe(false);
  expect(useCall.getState().on).toBe(true);
  // Otherwise the browser would close the dialog too.
  expect(press(new FakeElement('[data-talk]')).defaultPrevented).toBe(true);
  expect(useCall.getState().on).toBe(false);
});

it('leaves other keys alone', () => {
  useCall.setState({ on: true });
  press(new FakeElement('main'), 'a');
  expect(useCall.getState().on).toBe(true);
  expect(screen).toHaveBeenCalledOnce();
});
