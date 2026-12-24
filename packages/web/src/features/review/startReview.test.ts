import type { ReviewState } from '@p32/core';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../../api/client.ts';
import { startReview } from './startReview.ts';

afterEach(() => void vi.restoreAllMocks());

const request = { title: 't', intent: '', base: 'main', head: 'work' };
const created = { review: { id: 'r' } } as ReviewState;

it('leaves no review behind when the person cancels while it is made', async () => {
  const controller = new AbortController();
  vi.spyOn(api, 'createReview').mockImplementation(() => {
    controller.abort();
    return Promise.resolve(created);
  });
  const remove = vi.spyOn(api, 'deleteReview').mockResolvedValue(undefined as never);
  expect(await startReview(request, undefined, controller.signal)).toBeNull();
  expect(remove).toHaveBeenCalledWith('r');
});

it('makes nothing when the person cancels while a pull request is fetched', async () => {
  const controller = new AbortController();
  vi.spyOn(api, 'pullRequest').mockImplementation(() => {
    controller.abort();
    return Promise.resolve({ base: 'main', headRef: 'pr' } as never);
  });
  const create = vi.spyOn(api, 'createReview').mockResolvedValue(created);
  expect(await startReview(request, { number: 12, onNote: vi.fn() }, controller.signal)).toBeNull();
  expect(create).not.toHaveBeenCalled();
});

it('gives the review when nobody cancels', async () => {
  vi.spyOn(api, 'createReview').mockResolvedValue(created);
  const remove = vi.spyOn(api, 'deleteReview');
  expect(await startReview(request, undefined, new AbortController().signal)).toBe(created);
  expect(remove).not.toHaveBeenCalled();
});

it('shows the note of a pull request first, and starts with what was fetched then', async () => {
  const refs = { base: 'b', head: 'h', headRef: 'pr', note: 'Already merged.' };
  const fetch = vi.spyOn(api, 'pullRequest').mockResolvedValue(refs);
  const create = vi.spyOn(api, 'createReview').mockResolvedValue(created);
  const onNote = vi.fn();
  const { signal } = new AbortController();
  expect(await startReview(request, { number: 12, onNote }, signal)).toBeNull();
  expect(onNote).toHaveBeenCalledWith(refs);
  expect(create).not.toHaveBeenCalled();
  expect(await startReview(request, { number: 12, read: refs, onNote }, signal)).toBe(created);
  expect(fetch).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith({ ...request, base: 'b', head: 'pr' });
});
