import type { ProjectInfo, ProjectList, RecentProject } from '@p32/core';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { api, errorText } from '../../api/client.ts';
import { holdSaving } from '../../api/overlay.ts';
import { keys, queryClient } from '../../api/queries.ts';
import { cleanPath } from './paths.ts';

interface ProjectsState {
  menuOpen: boolean;
  /** picking: the system's folder window is open. opening: the server moves to the folder. */
  step: 'idle' | 'picking' | 'opening';
  error: string;
}

const idle: ProjectsState = { menuOpen: false, step: 'idle', error: '' };

export const useProjects = create<ProjectsState>(() => idle);

export const useProjectList = () =>
  useQuery({ queryKey: ['projects'], queryFn: api.projects, staleTime: 0 });

/** The folders to go back to. The open one is not a choice. */
export const otherFolders = ({ current, recent }: ProjectList): RecentProject[] =>
  recent.filter(({ root }) => root !== current);

/** The name of the open folder. */
export const openName = ({ current, recent }: ProjectList): string =>
  recent.find(({ root }) => root === current)?.name ?? current;

export const setMenu = (menuOpen: boolean): void => useProjects.setState({ menuOpen, error: '' });

/** The menu opens again, so an error is seen also after it was closed. */
const fail = (error: unknown): void =>
  useProjects.setState({ menuOpen: true, step: 'idle', error: errorText(error) });

/** A full load. Nothing of the last project may stay in memory. */
export const startOver = (): void => window.location.assign('/');

let waiting: AbortController | undefined;

/** Stops waiting for the folder window. The window itself belongs to the system and stays. */
export const stopWaiting = (): void => waiting?.abort();

/** Lets the person choose a folder in the system's own window, then opens it. */
export async function pickFolder(): Promise<void> {
  if (useProjects.getState().step !== 'idle') return;
  useProjects.setState({ menuOpen: true, step: 'picking', error: '' });
  waiting = new AbortController();
  const { signal } = waiting;
  try {
    const { path } = await api.pickFolder(signal);
    useProjects.setState({ step: 'idle' });
    if (path && !signal.aborted) await openFolder(path);
  } catch (error) {
    if (signal.aborted) useProjects.setState({ step: 'idle' });
    else fail(error);
  }
}

export async function openFolder(text: string): Promise<void> {
  const path = cleanPath(text);
  if (useProjects.getState().step !== 'idle' || !path) return;
  useProjects.setState({ menuOpen: true, step: 'opening', error: '' });
  let resume: (() => void) | undefined;
  try {
    if (queryClient.isMutating() > 0)
      throw new Error('Your last step in the review is still being saved. Try again in a moment.');
    // An edit sent after the move would land in the other project.
    resume = await holdSaving();
    const { current } = await api.openProject({ path });
    if (current !== queryClient.getQueryData<ProjectInfo>(keys.project)?.root) {
      startOver();
      return;
    }
    resume();
    useProjects.setState(idle);
  } catch (error) {
    resume?.();
    fail(error);
  }
}
