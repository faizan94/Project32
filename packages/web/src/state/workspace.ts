import {
  applyOverlay,
  type Box,
  changedFilesUnder,
  type FileChange,
  indexMap,
  type MapDiff,
  type MapDoc,
  type MapIndex,
  type Overlay,
  type ReviewState,
} from '@p32/core';
import { createContext, useContext, useMemo } from 'react';
import { errorText } from '../api/client.ts';
import { refreshAll, useMapDoc, useOverlay, useReview, useReviewDiff } from '../api/queries.ts';
import { parseLineId } from './lines.ts';
import { type Selection, usePlace } from './place.ts';

/** Everything known about the version of the map on screen. */
export interface Workspace {
  /** Read map with the person's layer on top. In a review it also holds removed boxes. */
  map: MapDoc;
  index: MapIndex;
  overlay: Overlay;
  review?: { state: ReviewState; diff: MapDiff };
}

export type WorkspaceState =
  | { status: 'loading' }
  | { status: 'error'; error: string; retry: () => void }
  | { status: 'ready'; workspace: Workspace };

export function useLoadWorkspace(): WorkspaceState {
  const reviewId = usePlace((place) => place.reviewId);
  const { data: state, error: reviewError } = useReview(reviewId);
  const stamp = useMemo(
    () => state && JSON.stringify([state.fingerprints, state.review.approval?.headSha]),
    [state],
  );
  const { data: diff, error: diffError } = useReviewDiff(reviewId, stamp);
  const { data: plain, error: plainError } = useMapDoc(reviewId === null);
  const { data: overlay, error: overlayError, refetch } = useOverlay();

  const read = reviewId ? diff?.map : plain;
  const map = useMemo(() => read && overlay && applyOverlay(read, overlay), [read, overlay]);
  const index = useMemo(() => map && indexMap(map), [map]);
  const error = overlayError ?? (reviewId ? (reviewError ?? diffError) : plainError);

  return useMemo((): WorkspaceState => {
    if (map && index && overlay) {
      if (!reviewId) return { status: 'ready', workspace: { map, index, overlay } };
      if (state && diff) {
        return {
          status: 'ready',
          workspace: { map, index, overlay, review: { state, diff } },
        };
      }
    }
    if (!error) return { status: 'loading' };
    const retry = () => {
      void refetch();
      refreshAll();
    };
    return { status: 'error', error: errorText(error), retry };
  }, [map, index, overlay, reviewId, state, diff, error, refetch]);
}

export const WorkspaceContext = createContext<WorkspaceState>({ status: 'loading' });

/** null until the map is loaded. */
export function useWorkspaceOrNull(): Workspace | null {
  const state = useContext(WorkspaceContext);
  return state.status === 'ready' ? state.workspace : null;
}

/** For parts that are only drawn once the map is loaded. */
export function useWorkspace(): Workspace {
  const workspace = useWorkspaceOrNull();
  if (!workspace) throw new Error('This part needs a loaded map');
  return workspace;
}

/** What the person selected, looked up in the map. changed holds the changed files it stands for. */
export type Target =
  | { kind: 'box'; box: Box; path?: string; changed: FileChange[] }
  | { kind: 'line'; id: string; from: Box; to: Box };

export function findTarget(workspace: Workspace, selection: Selection | null): Target | null {
  if (!selection) return null;
  if (selection.kind === 'line') {
    const ends = parseLineId(selection.id);
    const from = ends && workspace.index.byId.get(ends.from);
    const to = ends && workspace.index.byId.get(ends.to);
    return from && to ? { kind: 'line', id: selection.id, from, to } : null;
  }
  const box = workspace.index.byId.get(selection.id);
  if (!box) return null;
  const { path } = selection;
  const under = workspace.review
    ? changedFilesUnder(workspace.review.diff, workspace.index, box.id)
    : [];
  if (!path) return { kind: 'box', box, changed: under };
  return { kind: 'box', box, path, changed: under.filter((file) => file.path === path) };
}

export function useTarget(): Target | null {
  const workspace = useWorkspaceOrNull();
  const selection = usePlace((place) => place.selection);
  return useMemo(() => workspace && findTarget(workspace, selection), [workspace, selection]);
}
