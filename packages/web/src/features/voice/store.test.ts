import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Call } from './call.ts';
import type * as Store from './store.ts';

let store: typeof Store;
beforeAll(async () => {
  store = await import('./store.ts');
});
beforeEach(() => store.useCall.setState({ on: false, call: null, first: null }));

const fakeCall = () => ({ hear: vi.fn(), hold: vi.fn(), release: vi.fn() }) as unknown as Call;

it('starts the talk with the first words, and says them once', () => {
  store.talk.hear('open billing');
  expect(store.useCall.getState().on).toBe(true);
  const call = fakeCall();
  store.useCall.setState({ call });
  store.runFirst();
  store.runFirst();
  expect(call.hear).toHaveBeenCalledExactlyOnceWith('open billing');
  store.talk.hear('and then?');
  expect(call.hear).toHaveBeenLastCalledWith('and then?');
});

it('does not listen when the key went up before the talk was there', () => {
  store.talk.hold();
  store.talk.release();
  const call = fakeCall();
  store.useCall.setState({ call });
  store.runFirst();
  expect(call.hold).not.toHaveBeenCalled();
});
