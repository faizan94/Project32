import { create } from 'zustand';
import { fromQuery, type Place, startPlace, toQuery } from './url.ts';

export type { Place, Selection } from './url.ts';

/** Where the person is: floor, open group, selection, tab, review and point. The URL mirrors it. */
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

/** Opens a review, or goes Home with null. Both close the map. */
export const openReview = (reviewId: string | null): void => go({ ...startPlace, reviewId });

/** Opens the map at the parts of the product. */
export const openMap = (): void => go({ ...startPlace, floor: 'business' });

window.addEventListener('popstate', () =>
  usePlace.setState(fromQuery(window.location.search), true),
);
