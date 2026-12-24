import { beforeAll, describe, expect, it } from 'vitest';
import { ServerError } from '../api/client.ts';
import { stubWindow } from '../test/window.ts';
import type * as WorkspaceModule from './workspace.ts';

let toState: typeof WorkspaceModule.toState;
beforeAll(async () => {
  stubWindow();
  ({ toState } = await import('./workspace.ts'));
});

describe('what the page shows when reading again fails', () => {
  const workspace = {} as WorkspaceModule.Workspace;
  const retry = () => undefined;

  it('keeps the map but says that it may be old', () => {
    const state = toState(workspace, new Error('no connection'), retry);
    expect(state).toMatchObject({ status: 'ready', problem: { error: 'no connection' } });
  });
  it('stops showing a review that is gone', () => {
    const state = toState(workspace, new ServerError('No such review', 404), retry);
    expect(state).toMatchObject({ status: 'error', error: 'No such review' });
  });
  it('has no problem when all is well', () => {
    expect(toState(workspace, null, retry)).toEqual({ status: 'ready', workspace });
    expect(toState(undefined, null, retry)).toEqual({ status: 'loading' });
  });
});
