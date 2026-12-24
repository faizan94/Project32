import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { Empty, Failed, Loading } from '../../design/States.tsx';
import { Slot, useAllMarks } from '../../plugins/registry.tsx';
import { usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { Breadcrumbs } from './Breadcrumbs.tsx';
import { Canvas } from './Canvas.tsx';
import { BUSINESS_VIEW } from './edits.ts';
import { toEdges, toNodes } from './flow.ts';
import './map.css';
import { useLayout } from './useLayout.ts';
import { useMapKeys } from './useMapKeys.ts';
import { useRepairedPlace } from './useRepairedPlace.ts';
import { useView } from './useView.ts';

/** Turns the current view into nodes and edges. Canvas draws them. */
export function MapCanvas() {
  useMapKeys();
  useRepairedPlace();
  const { overlay, review } = useWorkspace();
  const selection = usePlace((place) => place.selection);
  const { id, view } = useView();
  const { result: layout, error } = useLayout(view, id);
  const marks = useAllMarks(view.boxes);
  const nodes = layout
    ? toNodes({
        view,
        automatic: layout.positions,
        saved: overlay.positions[id] ?? {},
        marks,
        selection,
        diff: review?.diff,
      })
    : [];
  const edges = layout ? toEdges({ view, selection, nodes, layout }) : [];
  return (
    <ReactFlowProvider>
      {!layout && !error && view.boxes.length > 0 && (
        <div className="appear-late absolute inset-x-0 top-[20vh] z-10">
          <Loading label="Placing the boxes" />
        </div>
      )}
      {error && (
        <div className="absolute inset-x-0 top-[20vh] z-10 mx-auto max-w-md">
          <Failed error={`Could not lay out the map. ${error}`} />
        </div>
      )}
      {view.boxes.length === 0 && id !== BUSINESS_VIEW && (
        <div className="absolute inset-x-0 top-[20vh] z-10">
          <Empty title="Nothing here">
            This part of the project has no files the reader understands.
          </Empty>
        </div>
      )}
      <Canvas
        nodes={nodes}
        edges={edges}
        viewId={id}
        fitKey={`${id}|${review?.state.review.id ?? ''}`}
      />
      <Breadcrumbs />
      <Slot name="canvas" props={{}} />
    </ReactFlowProvider>
  );
}
