import { businessView, fileId, type Floor, ROOT_ID, viewAt } from '@p32/core';
import { useMemo } from 'react';
import { holdsFolders } from '../../state/folders.ts';
import { usePlace } from '../../state/place.ts';
import { useWorkspaceOrNull, type Workspace } from '../../state/workspace.ts';
import { codeFloor, type FloorView } from './codeFloor.ts';
import { BUSINESS_VIEW } from './edits.ts';

interface OpenView {
  /** The key for saved positions. */
  id: string;
  view: FloorView;
}

function viewOf({ map, index, review }: Workspace, floor: Floor, wanted: string): OpenView {
  if (floor === 'business') return { id: BUSINESS_VIEW, view: businessView(map) };
  // A saved link may point to a group that is gone.
  const id = index.byId.get(wanted)?.kind === 'group' ? wanted : ROOT_ID;
  // Only folders belong on this floor. The map says so when there are none.
  if (floor === 'architecture' && !holdsFolders(index, id))
    return { id, view: { boxes: [], lines: [] } };
  if (floor === 'architecture') return { id, view: viewAt(map, id, review?.diff.lines) };
  const changed = new Set(review?.diff.files.map((file) => fileId(file.path)));
  return {
    // A folder with subfolders has a view on both floors, and boxes have their own place in each.
    id: holdsFolders(index, id) ? `code ${id}` : id,
    view: codeFloor(map, index, id, changed, review?.diff.lines),
  };
}

/** What the map shows now. null until the map is loaded. */
export function useViewOrNull(): OpenView | null {
  const workspace = useWorkspaceOrNull();
  const floor = usePlace((place) => place.floor);
  const viewId = usePlace((place) => place.viewId);
  return useMemo(() => workspace && viewOf(workspace, floor, viewId), [workspace, floor, viewId]);
}

/** For parts that are only drawn once the map is loaded. */
export function useView(): OpenView {
  const open = useViewOrNull();
  if (!open) throw new Error('This part needs a loaded map');
  return open;
}
