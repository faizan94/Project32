import { emptyOverlay, type ProjectList } from '@p32/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../api/client.ts';
import { editOverlay } from '../../api/overlay.ts';
import { keys, queryClient } from '../../api/queries.ts';
import {
  openFolder,
  openName,
  otherFolders,
  pickFolder,
  setMenu,
  stopWaiting,
  useProjects,
} from './projects.ts';

const list = (current: string): ProjectList => ({ current, recent: [] });
const assign = vi.fn();

beforeEach(() => {
  vi.stubGlobal('window', { location: { assign } });
  queryClient.setQueryData(keys.project, { root: '/one' });
  useProjects.setState({ menuOpen: false, step: 'idle', error: '' });
});
afterEach(() => {
  assign.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Each test ends without a move, or a move would hold the saving of the next one.
it('shows why a folder cannot be opened and stays on this project', async () => {
  vi.spyOn(api, 'openProject').mockRejectedValue(new Error('This is not a folder: /x'));
  await openFolder('/x');
  expect(useProjects.getState()).toEqual({
    menuOpen: true,
    step: 'idle',
    error: 'This is not a folder: /x',
  });
  expect(assign).not.toHaveBeenCalled();
  setMenu(false);
  expect(useProjects.getState().error).toBe('');
});

it('does not reload when the folder is the open one', async () => {
  vi.spyOn(api, 'openProject').mockResolvedValue(list('/one'));
  await openFolder('/one');
  expect(assign).not.toHaveBeenCalled();
  expect(useProjects.getState().menuOpen).toBe(false);
});

it('opens nothing when the folder window is closed without a choice', async () => {
  const open = vi.spyOn(api, 'openProject');
  vi.spyOn(api, 'pickFolder').mockResolvedValue({ path: null });
  await pickFolder();
  expect(open).not.toHaveBeenCalled();
  expect(useProjects.getState()).toMatchObject({ step: 'idle', error: '' });
});

it('opens nothing after the person stopped waiting, and shows no error', async () => {
  const open = vi.spyOn(api, 'openProject');
  vi.spyOn(api, 'pickFolder').mockImplementation(
    (signal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(new Error('aborted'))),
      ),
  );
  const picking = pickFolder();
  expect(useProjects.getState().step).toBe('picking');
  await openFolder('/two');
  stopWaiting();
  await picking;
  expect(open).not.toHaveBeenCalled();
  expect(useProjects.getState()).toMatchObject({ step: 'idle', error: '' });
});

it('tells the open folder from the others', () => {
  const recent = ['one', 'two', 'three'].map((name) => ({ root: `/${name}`, name, openedAt: '' }));
  const all = { current: '/two', recent };
  expect(otherFolders(all).map(({ name }) => name)).toEqual(['one', 'three']);
  expect(openName(all)).toBe('two');
  expect(openName({ current: '/new', recent })).toBe('/new');
});

it('saves the last edit, moves, and starts the page fresh', async () => {
  const order: string[] = [];
  queryClient.setQueryData(keys.overlay, emptyOverlay());
  vi.spyOn(api, 'saveOverlay').mockImplementation((overlay) => {
    order.push('save');
    return Promise.resolve(overlay);
  });
  vi.spyOn(api, 'pickFolder').mockResolvedValue({ path: '/two' });
  vi.spyOn(api, 'openProject').mockImplementation(({ path }) => {
    order.push(`open ${path}`);
    return Promise.resolve(list(path));
  });
  editOverlay((overlay) => overlay, 500);
  await pickFolder();
  expect(order).toEqual(['save', 'open /two']);
  expect(assign).toHaveBeenCalledWith('/');
});
