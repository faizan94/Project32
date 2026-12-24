import { FLOORS, type Floor, ROOT_ID } from '@p32/core';

export type Selection =
  /** path is set when one file without its own box is meant, such as an image. */
  { kind: 'box'; id: string; path?: string } | { kind: 'line'; id: string };

export interface Place {
  floor: Floor;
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
  floor: 'business',
  viewId: ROOT_ID,
  selection: null,
  tool: null,
  reviewId: null,
  pointId: null,
};

/** Values equal to the start place are left out to keep the URL short. */
export function toQuery(place: Place): string {
  const query = new URLSearchParams();
  if (place.floor !== startPlace.floor) query.set('floor', place.floor);
  if (place.viewId !== startPlace.viewId) query.set('view', place.viewId);
  if (place.selection) query.set(place.selection.kind, place.selection.id);
  if (place.selection?.kind === 'box' && place.selection.path)
    query.set('path', place.selection.path);
  if (place.tool) query.set('tab', place.tool);
  if (place.reviewId) query.set('review', place.reviewId);
  if (place.pointId) query.set('point', place.pointId);
  return query.size > 0 ? `?${query}` : '';
}

export function fromQuery(search: string): Place {
  const query = new URLSearchParams(search);
  const box = query.get('box');
  const line = query.get('line');
  const path = query.get('path');
  let selection: Selection | null = null;
  if (box) selection = path ? { kind: 'box', id: box, path } : { kind: 'box', id: box };
  else if (line) selection = { kind: 'line', id: line };
  // Links from before the business floor was the start name a folder and no floor.
  const floor = query.get('floor') ?? (query.has('view') ? 'architecture' : startPlace.floor);
  return {
    floor: FLOORS.find((known) => known === floor) ?? startPlace.floor,
    viewId: query.get('view') ?? startPlace.viewId,
    selection,
    tool: query.get('tab'),
    reviewId: query.get('review'),
    pointId: query.get('point'),
  };
}
