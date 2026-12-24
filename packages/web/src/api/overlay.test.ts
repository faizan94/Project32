import { emptyOverlay, type Overlay } from '@p32/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from './client.ts';
import { editOverlay } from './overlay.ts';
import { keys, queryClient } from './queries.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const rename = (title: string) =>
  editOverlay((overlay) => ({ ...overlay, titles: { ...overlay.titles, [title]: title } }));

it('keeps an edit that could not be saved and tries again', async () => {
  queryClient.setQueryData(keys.overlay, emptyOverlay());
  const save = vi
    .spyOn(api, 'saveOverlay')
    .mockRejectedValueOnce(new Error('disk full'))
    .mockRejectedValueOnce(new Error('disk full'))
    .mockImplementation((overlay) => Promise.resolve(overlay));
  rename('first');
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledOnce();
  expect(queryClient.getQueryData<Overlay>(keys.overlay)?.titles).toEqual({ first: 'first' });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(save).toHaveBeenCalledTimes(3);
  expect(save.mock.lastCall?.[0].titles).toEqual({ first: 'first' });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(save).toHaveBeenCalledTimes(3);
});

it('saves an edit made while another one was being saved', async () => {
  queryClient.setQueryData(keys.overlay, emptyOverlay());
  let finish: () => void = () => undefined;
  const save = vi
    .spyOn(api, 'saveOverlay')
    .mockImplementationOnce((overlay) => new Promise((done) => (finish = () => done(overlay))))
    .mockImplementation((overlay) => Promise.resolve(overlay));
  rename('first');
  await vi.advanceTimersByTimeAsync(0);
  rename('second');
  await vi.advanceTimersByTimeAsync(0);
  finish();
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.lastCall?.[0].titles).toEqual({ first: 'first', second: 'second' });
});
