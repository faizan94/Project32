import { FLOORS, type Floor, ROOT_ID } from '@p32/core';

export interface Selection {
  kind: 'box' | 'line';
  id: string;
}

export interface Place {
  /** The open floor of the map. null while the map is closed: Home, or a review. */
  floor: Floor | null;
  /** The group whose inside is on screen. */
  viewId: string;
  selection: Selection | null;
  /** Open inspector tab. null picks the first that fits. */
  tool: string | null;
  reviewId: string | null;
  /** The open point of the review. null until the Change screen picks one. */
  pointId: string | null;
}

export const startPlace: Place = {
  floor: null,
  viewId: ROOT_ID,
  selection: null,
  tool: null,
  reviewId: null,
  pointId: null,
};

/** Values equal to the start place are left out to keep the URL short. */
export function toQuery(place: Place): string {
  const query = new URLSearchParams();
  if (place.floor) query.set('floor', place.floor);
  if (place.viewId !== startPlace.viewId) query.set('view', place.viewId);
  if (place.selection) query.set(place.selection.kind, place.selection.id);
  if (place.tool) query.set('tab', place.tool);
  if (place.reviewId) query.set('review', place.reviewId);
  if (place.pointId) query.set('point', place.pointId);
  return query.size > 0 ? `?${query}` : '';
}

/** A link that names anything on the map opens the map. Old links do not always name a floor. */
function floorOf(query: URLSearchParams): Floor | null {
  const known = FLOORS.find((floor) => floor === query.get('floor'));
  if (known) return known;
  if (query.has('view')) return 'architecture';
  return ['floor', 'box', 'line'].some((name) => query.has(name)) ? 'business' : null;
}

export function fromQuery(search: string): Place {
  const query = new URLSearchParams(search);
  const box = query.get('box');
  const line = query.get('line');
  return {
    floor: floorOf(query),
    viewId: query.get('view') ?? startPlace.viewId,
    selection: box ? { kind: 'box', id: box } : line ? { kind: 'line', id: line } : null,
    tool: query.get('tab'),
    reviewId: query.get('review'),
    pointId: query.get('point'),
  };
}
