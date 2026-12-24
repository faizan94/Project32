import { useEffect } from 'react';
import { editOverlay } from '../../api/overlay.ts';
import type { Marks } from '../../plugins/types.ts';
import { BUSINESS_VIEW, isAiText } from '../../state/parts.ts';
import type { Selection } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import type { FloorView } from './codeFloor.ts';
import { savePositions } from './edits.ts';
import { type BoxNode, toEdges, toFrames, toNodes } from './flow.ts';
import type { Outside } from './connections.ts';
import { useShape } from './shape.ts';
import { useLayout } from './useLayout.ts';

interface Input {
  /** The key of the saved places. */
  id: string;
  view: FloorView;
  /** The map is fitted to the window when this changes. */
  fitKey: string;
  marks: Marks[];
  selection: Selection | null;
  outside?: ReadonlyMap<string, Outside>;
}

/** Turns a view into what Canvas draws. */
export function useDrawing({ id, view, fitKey, marks, selection, outside }: Input) {
  const workspace = useWorkspace();
  const { overlay, review } = workspace;
  const { result: layout, error, retry } = useLayout(view, useShape(), fitKey);
  const saved = view.frames ? {} : (overlay.positions[id] ?? {});
  const aiTexts = new Set(
    view.boxes.filter((box) => isAiText(workspace, box)).map((box) => box.id),
  );
  const nodes = layout
    ? toNodes({
        view,
        automatic: layout.positions,
        saved,
        marks,
        selection,
        diff: review?.diff,
        aiTexts,
        ...(outside ? { outside } : {}),
      })
    : [];
  const isComplete = !error && nodes.length === view.boxes.length;
  useKeptPlaces(id === BUSINESS_VIEW && overlay.parts.length > 0 && isComplete ? nodes : []);
  return {
    nodes,
    edges: layout ? toEdges({ view, selection, marks, nodes, layout }) : [],
    frames: layout ? toFrames(view, layout) : [],
    isPlacing: !layout && !error && view.boxes.length > 0,
    error,
    retry,
  };
}

/** Parts the person kept stay where they were drawn first, whatever the code does later. */
function useKeptPlaces(nodes: BoxNode[]): void {
  const { overlay } = useWorkspace();
  const saved = overlay.positions[BUSINESS_VIEW] ?? {};
  const isNew = nodes.some((node) => !(node.id in saved));
  useEffect(() => {
    if (!isNew) return;
    const places = Object.fromEntries(nodes.map((node) => [node.id, node.position]));
    editOverlay((current) => savePositions(current, BUSINESS_VIEW, places));
  });
}
