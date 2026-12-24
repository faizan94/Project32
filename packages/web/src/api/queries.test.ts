import { MutationObserver, onlineManager, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { forgetReview, keys, queryClient } from './queries.ts';

afterEach(() => {
  onlineManager.setOnline(true);
  queryClient.clear();
});

it('works when the browser says it is offline', async () => {
  onlineManager.setOnline(false);
  const read = vi.fn(() => Promise.resolve(1));
  const write = vi.fn(() => Promise.resolve(1));
  const stop = new QueryObserver(queryClient, { queryKey: ['x'], queryFn: read }).subscribe(
    () => undefined,
  );
  void new MutationObserver(queryClient, { mutationFn: write }).mutate();
  await vi.waitFor(() => {
    expect(read).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce();
  });
  stop();
});

it('reads a file again when its version in the review is another one', () => {
  expect(keys.file('a.ts', 'main', 'v1')).not.toEqual(keys.file('a.ts', 'main', 'v2'));
});

it('forgets everything about a deleted review and nothing else', () => {
  queryClient.setQueryData(keys.review('a'), 1);
  queryClient.setQueryData([...keys.reviewDiff('a'), 'stamp'], 1);
  queryClient.setQueryData(keys.review('b'), 1);
  forgetReview('a');
  const left = queryClient.getQueryCache().getAll();
  expect(left.map((query) => query.queryKey)).toEqual([keys.review('b')]);
});
