import { type Floor, ROOT_ID, viewAt } from '@p32/core';
import { useMemo } from 'react';
import { holdsFolders } from '../../state/folders.ts';
import { BUSINESS_VIEW } from '../../state/parts.ts';
import { usePlace } from '../../state/place.ts';
import { useWorkspace, useWorkspaceOrNull, type Workspace } from '../../state/workspace.ts';
import { codeFloor, type FloorView } from './codeFloor.ts';
import { gapNotes } from './gaps.ts';
import { partNotes } from './partNotes.ts';

interface OpenView {
  /** The key for saved positions. */
  id: string;
  view: FloorView;
}

const partsFloor = (workspace: Workspace): FloorView => ({
  ...workspace.partsView,
  notes: partNotes(workspace),
});

const withGaps = (workspace: Workspace, view: FloorView): FloorView => ({
  ...view,
  notes: gapNotes(workspace, view.boxes),
});

/** The parts of the product, whatever floor is open. */
export function usePartsView(): FloorView {
  const workspace = useWorkspace();
  return useMemo(() => partsFloor(workspace), [workspace]);
}

function viewOf(workspace: Workspace, floor: Floor, wanted: string): OpenView {
  if (floor === 'business') return { id: BUSINESS_VIEW, view: partsFloor(workspace) };
  const { map, index } = workspace;
  // A saved link may point to a group that is gone.
  const id = index.byId.get(wanted)?.kind === 'group' ? wanted : ROOT_ID;
  // Only folders belong on this floor. The map says so when there are none.
  if (floor === 'architecture' && !holdsFolders(index, id))
    return { id, view: { boxes: [], lines: [] } };
  if (floor === 'architecture') return { id, view: withGaps(workspace, viewAt(map, id)) };
  return {
    // A folder with subfolders has a view on both floors, and boxes have their own place in each.
    id: holdsFolders(index, id) ? `code ${id}` : id,
    view: withGaps(workspace, codeFloor(map, index, id)),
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
