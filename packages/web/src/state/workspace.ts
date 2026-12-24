import {
  applyOverlay,
  type Box,
  type FileChange,
  type MapDiff,
  type MapDoc,
  type MapIndex,
  type MapView,
  type Overlay,
  type Part,
  type ReviewState,
} from '@p32/core';
import { createContext, useContext, useMemo } from 'react';
import { errorText, ServerError } from '../api/client.ts';
import { refreshAll, useMapDoc, useOverlay, useReview, useReviewDiff } from '../api/queries.ts';
import { inReadingOrder } from './changes.ts';
import { parseLineId } from './lines.ts';
import { changedByBox, shownParts, withPartChanges, withParts } from './parts.ts';
import { type Selection, usePlace } from './place.ts';

/** Everything known about the version of the map on screen. */
export interface Workspace {
  /** Read map with the person's layer on top. In a review it also holds removed boxes. */
  map: MapDoc;
  index: MapIndex;
  overlay: Overlay;
  /** The parts of the product that Home shows. */
  parts: Part[];
  /** The parts as boxes, with the lines between them. */
  partsView: MapView;
  review?: CurrentReview;
}

export interface CurrentReview {
  state: ReviewState;
  diff: MapDiff;
  /** Changed files by box id. */
  changed: Map<string, FileChange[]>;
  /** Differs when the code or the intent is different. An AI answer belongs to one version. */
  version: string;
}

export const versionOf = ({ fingerprints, review }: ReviewState): string =>
  JSON.stringify([fingerprints, review.intent]);

export type WorkspaceState =
  | { status: 'loading' }
  | { status: 'error'; error: string; retry: () => void }
  /** problem: the last try to read it again failed, so what is on screen may be old. */
  | { status: 'ready'; workspace: Workspace; problem?: { error: string; retry: () => void } };

/** Old data stays usable when a refresh fails, except when the review itself is gone. */
export function toState(
  workspace: Workspace | undefined,
  error: Error | null,
  retry: () => void,
): WorkspaceState {
  const isGone = error instanceof ServerError && error.status === 404;
  if (workspace && !isGone) {
    if (!error) return { status: 'ready', workspace };
    return { status: 'ready', workspace, problem: { error: errorText(error), retry } };
  }
  return error ? { status: 'error', error: errorText(error), retry } : { status: 'loading' };
}

export function useLoadWorkspace(): WorkspaceState {
  const reviewId = usePlace((place) => place.reviewId);
  const { data: state, error: reviewError } = useReview(reviewId);
  const stamp = useMemo(
    () => state && JSON.stringify([state.fingerprints, state.review.approval?.headSha]),
    [state],
  );
  const { data: readDiff, error: diffError } = useReviewDiff(reviewId, stamp);
  const diff = useMemo(() => readDiff && inReadingOrder(readDiff), [readDiff]);
  const { data: plain, error: plainError } = useMapDoc(reviewId === null);
  const { data: overlay, error: overlayError, refetch } = useOverlay();

  const read = reviewId ? diff?.map : plain;
  const base = useMemo(() => {
    if (!read || !overlay) return undefined;
    // Goals of older versions are not drawn any more.
    const code = applyOverlay(read, { ...overlay, goals: [] });
    const parts = shownParts(code, overlay);
    return { overlay, parts, ...withParts(code, parts, reviewId ? diff : undefined) };
  }, [read, overlay, reviewId, diff]);
  const version = useMemo(() => state && versionOf(state), [state]);
  const error = overlayError ?? (reviewId ? (reviewError ?? diffError) : plainError);

  const workspace = useMemo((): Workspace | undefined => {
    if (!base || !reviewId) return base;
    if (!state || !diff || version === undefined) return undefined;
    const changed = changedByBox(diff, base.index, base.parts);
    return {
      ...base,
      review: { state, diff: withPartChanges(diff, base.parts), changed, version },
    };
  }, [base, reviewId, state, diff, version]);

  return useMemo(() => {
    const retry = () => {
      // An overlay that is there may hold edits that are not saved yet.
      if (!overlay) void refetch();
      refreshAll();
    };
    return toState(workspace, error, retry);
  }, [workspace, error, overlay, refetch]);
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
  const under = workspace.review?.changed.get(box.id) ?? [];
  if (!path) return { kind: 'box', box, changed: under };
  return { kind: 'box', box, path, changed: under.filter((file) => file.path === path) };
}

export function useTarget(): Target | null {
  const workspace = useWorkspaceOrNull();
  const selection = usePlace((place) => place.selection);
  return useMemo(() => workspace && findTarget(workspace, selection), [workspace, selection]);
}
