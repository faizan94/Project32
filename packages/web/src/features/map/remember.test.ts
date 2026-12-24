import { expect, it, vi } from 'vitest';
import type { LayoutResult } from './layout.ts';
import { remembered } from './remember.ts';

const result: LayoutResult = { positions: { a: { x: 1, y: 2 } }, routes: {}, frames: {} };
const input = { boxes: [], lines: [], shape: 'wide' as const };

function memory(setItem?: () => void): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: setItem ?? ((key: string, value: string) => void map.set(key, value)),
  } as unknown as Storage;
}

it('asks once for the same input, and again for another', async () => {
  const layout = vi.fn(() => Promise.resolve(result));
  const store = memory();
  expect(await remembered(layout, store)(input)).toEqual(result);
  expect(await remembered(layout, store)(input)).toEqual(result);
  expect(layout).toHaveBeenCalledTimes(1);
  await remembered(layout, store)({ ...input, shape: 'tall' });
  expect(layout).toHaveBeenCalledTimes(2);
});
it('still gives the layout when it cannot be kept', async () => {
  const full = memory(() => {
    throw new Error('full');
  });
  expect(await remembered(() => Promise.resolve(result), full)(input)).toEqual(result);
});
it('does not keep a failure', async () => {
  const store = memory();
  await expect(remembered(() => Promise.reject(new Error('no')), store)(input)).rejects.toThrow();
  expect(await remembered(() => Promise.resolve(result), store)(input)).toEqual(result);
});
