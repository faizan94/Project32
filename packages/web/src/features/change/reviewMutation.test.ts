import type { ReviewState } from '@p32/core';
import { MutationObserver, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../../api/client.ts';
import { keys, queryClient } from '../../api/queries.ts';
import { isShown, onToast } from '../../design/toast.tsx';
import { closeAsSeen, reviewMutation, sendOnce } from './reviewMutation.ts';

const stateOf = (text: string) => ({ review: { title: text } }) as ReviewState;
const later = <T>(value: T, ms: number) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

afterEach(() => {
  queryClient.clear();
  vi.restoreAllMocks();
});

it('writes an answer into the review it belongs to, also after a switch', async () => {
  queryClient.setQueryData(keys.review('b'), stateOf('b'));
  const observer = new MutationObserver(queryClient, reviewMutation);
  const step = observer.mutate({ id: 'a', send: () => later(stateOf('a, settled'), 20) });
  // A page that now shows review b gives the options again on every render.
  observer.setOptions(reviewMutation);
  await step;
  expect(queryClient.getQueryData(keys.review('a'))).toEqual(stateOf('a, settled'));
  expect(queryClient.getQueryData(keys.review('b'))).toEqual(stateOf('b'));
});

it('sends a double click once, and the same step again later', async () => {
  const first = sendOnce('ok a.ts', () => Promise.resolve(stateOf('a')));
  expect(sendOnce('ok a.ts', () => Promise.resolve(stateOf('a')))).toBeNull();
  expect(sendOnce('ok b.ts', () => Promise.resolve(stateOf('b')))).not.toBeNull();
  await first?.();
  expect(sendOnce('ok a.ts', () => Promise.resolve(stateOf('a')))).not.toBeNull();
});

it('is not overwritten by a read that started before it', async () => {
  const read = () => later(stateOf('before'), 40);
  const stop = new QueryObserver(queryClient, {
    queryKey: keys.review('a'),
    queryFn: read,
  }).subscribe(() => undefined);
  await new MutationObserver(queryClient, reviewMutation).mutate({
    id: 'a',
    send: () => later(stateOf('after'), 5),
  });
  await later(null, 80);
  expect(queryClient.getQueryData(keys.review('a'))).toEqual(stateOf('after'));
  stop();
});

it('clears the error of a refused approval when an approval is taken', async () => {
  const shown: string[] = [];
  const stop = onToast(({ text }) => shown.push(text));
  const send = (run: () => Promise<ReviewState>) =>
    new MutationObserver(queryClient, reviewMutation)
      .mutate({ id: 'a', kind: 'decision', send: run })
      .catch(() => undefined);
  await send(() => Promise.reject(new Error('roles.ts changed')));
  expect(shown).toEqual(['roles.ts changed']);
  expect(isShown('roles.ts changed')).toBe(true);
  await send(() => Promise.resolve(stateOf('a')));
  expect(isShown('roles.ts changed')).toBe(false);
  stop();
});

it('never signs a version that was not on screen', async () => {
  vi.spyOn(api, 'review').mockResolvedValue({ ...stateOf('a'), version: 'v2' });
  const settle = vi.spyOn(api, 'settle').mockResolvedValue(stateOf('signed'));
  const request = { verdict: 'approved', note: '' } as const;
  await expect(closeAsSeen('a', 'v1', request)).rejects.toThrow('The code changed');
  expect(settle).not.toHaveBeenCalled();
  expect(await closeAsSeen('a', 'v2', request)).toEqual(stateOf('signed'));
});
