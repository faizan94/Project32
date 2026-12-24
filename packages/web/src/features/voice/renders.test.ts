import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRenderWaiter } from './renders.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('waits for the page to draw, however long that takes, but not forever', async () => {
  const waiter = createRenderWaiter();
  const ready = vi.fn();
  void waiter.next().then(ready);
  await vi.advanceTimersByTimeAsync(500);
  expect(ready).not.toHaveBeenCalled();
  waiter.drawn();
  await vi.advanceTimersByTimeAsync(0);
  expect(ready).toHaveBeenCalledOnce();
  void waiter.next().then(ready);
  await vi.advanceTimersByTimeAsync(1000);
  expect(ready).toHaveBeenCalledTimes(2);
});
