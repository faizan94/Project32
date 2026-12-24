import { afterEach, expect, it, vi } from 'vitest';
import type { LayoutResult } from './layout.ts';
import { restartable } from './restart.ts';

const result: LayoutResult = { positions: {}, routes: {}, frames: {} };
const input = { boxes: [], lines: [], shape: 'wide' as const };
const never = () => new Promise<LayoutResult>(() => undefined);
const works = () => Promise.resolve(result);

afterEach(() => void vi.useRealTimers());

it('gives an error when the worker crashes, and starts a new one next time', async () => {
  let crash: (error: Error) => void = () => undefined;
  const stop = vi.fn();
  const start = vi
    .fn()
    .mockImplementationOnce((onCrash: typeof crash) => {
      crash = onCrash;
      return { layout: never, stop };
    })
    .mockImplementation(() => ({ layout: works, stop }));
  const layout = restartable(start, 1000);
  const waiting = [layout(input), layout(input)];
  crash(new Error('out of memory'));
  for (const answer of waiting) await expect(answer).rejects.toThrow('out of memory');
  expect(await layout(input)).toBe(result);
  expect(await layout(input)).toBe(result);
  expect(start).toHaveBeenCalledTimes(2);
  expect(stop).toHaveBeenCalledTimes(1);
});

it('gives up on a worker that never answers', async () => {
  vi.useFakeTimers();
  const start = vi
    .fn()
    .mockReturnValueOnce({ layout: never, stop: () => undefined })
    .mockReturnValue({ layout: works, stop: () => undefined });
  const layout = restartable(start, 1000);
  const waiting = expect(layout(input)).rejects.toThrow('took too long');
  await vi.advanceTimersByTimeAsync(1000);
  await waiting;
  expect(await layout(input)).toBe(result);
});
