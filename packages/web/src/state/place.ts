import { ROOT_ID } from '@p32/core';
import { create } from 'zustand';
import { fromQuery, type Place, toQuery } from './url.ts';

export type { Place, Selection } from './url.ts';

/** Where the person is: floor, open group, selection, review and tab. The URL mirrors it. */
export const usePlace = create<Place>(() => fromQuery(window.location.search));

/** Changes the place. A big step adds a browser history entry, a small one does not. */
export function go(patch: Partial<Place>): void {
  const before = usePlace.getState();
  const next = { ...before, ...patch };
  usePlace.setState(next, true);
  const big =
    next.floor !== before.floor ||
    next.viewId !== before.viewId ||
    next.reviewId !== before.reviewId;
  window.history[big ? 'pushState' : 'replaceState'](
    null,
    '',
    toQuery(next) || window.location.pathname,
  );
}

/** Corrects a place that cannot be shown, without a new history entry. */
export function correctPlace(patch: Partial<Place>): void {
  const next = { ...usePlace.getState(), ...patch };
  usePlace.setState(next, true);
  window.history.replaceState(null, '', toQuery(next) || window.location.pathname);
}

/** Opens a review, or leaves review mode with null. Both start at the top of the map. */
export const openReview = (reviewId: string | null): void =>
  go({ reviewId, floor: 'architecture', viewId: ROOT_ID, selection: null, tool: null });

window.addEventListener('popstate', () =>
  usePlace.setState(fromQuery(window.location.search), true),
);
