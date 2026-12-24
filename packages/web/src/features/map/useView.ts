import { businessView, type MapView, ROOT_ID, viewAt } from '@p32/core';
import { useMemo } from 'react';
import { usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { BUSINESS_VIEW } from './edits.ts';

/** What the map shows now. id is the key for saved positions. */
export function useView(): { id: string; view: MapView } {
  const { map, index, review } = useWorkspace();
  const floor = usePlace((place) => place.floor);
  const wanted = usePlace((place) => place.viewId);
  // A saved link may point to a group that is gone.
  const groupId = index.byId.get(wanted)?.kind === 'group' ? wanted : ROOT_ID;
  const lines = review?.diff.lines;
  return useMemo(
    () =>
      floor === 'business'
        ? { id: BUSINESS_VIEW, view: businessView(map) }
        : { id: groupId, view: viewAt(map, groupId, lines) },
    [floor, map, groupId, lines],
  );
}
