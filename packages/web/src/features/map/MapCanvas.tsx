import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { gapWords } from '@p32/core';
import { useMemo } from 'react';
import { Button } from '../../design/Button.tsx';
import { Empty, Loading, Notice } from '../../design/States.tsx';
import { Slot, useAllMarks } from '../../plugins/registry.tsx';
import { useCoveredWidth } from '../../state/narrow.ts';
import { holdsFolders } from '../../state/folders.ts';
import { placeForFloor } from '../../state/navigate.ts';
import { go, usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { Breadcrumbs } from './Breadcrumbs.tsx';
import { Canvas } from './Canvas.tsx';
import { outsideOf } from './connections.ts';
import './map.css';
import { useDrawing } from './useDrawing.ts';
import { useMapKeys } from './useMapKeys.ts';
import { useRepairedPlace } from './useRepairedPlace.ts';
import { useView } from './useView.ts';

/** The map of the open floor. */
export function MapCanvas() {
  useMapKeys();
  useRepairedPlace();
  const { map, index } = useWorkspace();
  const selection = usePlace((place) => place.selection);
  const floor = usePlace((place) => place.floor);
  const { id, view } = useView();
  const covered = useCoveredWidth();
  const marks = useAllMarks(view.boxes);
  const outside = useMemo(() => outsideOf(map, index, view), [map, index, view]);
  const { nodes, edges, frames, isPlacing, error, retry } = useDrawing({
    id,
    view,
    marks,
    selection,
    // Every file is in a part, so nothing is outside that floor.
    ...(floor === 'business' ? {} : { outside }),
  });
  const gaps = gapWords(map);
  const hasNoFolders = floor === 'architecture' && index.byId.size > 1 && !holdsFolders(index, id);
  return (
    <ReactFlowProvider>
      {isPlacing && (
        <div className="appear-late absolute inset-x-0 top-[20vh] z-10">
          <Loading label="Placing the parts" />
        </div>
      )}
      {error && (
        <div
          data-over-map
          className="absolute inset-x-0 bottom-18 z-10 mx-auto w-fit max-w-md rounded-control bg-surface shadow-float"
        >
          <Notice tone="changed">
            <span className="mr-3">This is a simple layout. {error}</span>
            <Button onClick={retry}>Try again</Button>
          </Notice>
        </div>
      )}
      {hasNoFolders && (
        <div className="absolute inset-x-0 top-[20vh] z-10">
          <Empty title="This folder has no subfolders.">
            <Button
              variant="primary"
              onClick={() => go(placeForFloor(index, 'code', usePlace.getState()))}
            >
              Show its files
            </Button>
          </Empty>
        </div>
      )}
      {view.boxes.length === 0 && !hasNoFolders && (
        <div className="absolute inset-x-0 top-[20vh] z-10">
          <Empty title="Nothing here">
            {floor === 'code'
              ? 'There are no files in this folder or its subfolders.'
              : 'This part of the project has no files the reader understands.'}
            {index.byId.size <= 1 &&
              ' Click the project name at the top to open another folder on this computer.'}
          </Empty>
        </div>
      )}
      <Canvas nodes={nodes} frames={frames} edges={edges} viewId={id} />
      <div
        style={{ right: covered }}
        className="pointer-events-none absolute top-0 left-0 z-10 flex p-3 *:pointer-events-auto"
      >
        <Breadcrumbs />
      </div>
      {gaps && (
        <p
          data-over-map
          className="absolute bottom-3 left-14 z-10 max-w-md rounded-control border border-edge bg-surface px-3 py-1.5 text-xs text-soft shadow-box [overflow-wrap:anywhere]"
        >
          {gaps}
        </p>
      )}
      <Slot name="canvas" props={{}} />
    </ReactFlowProvider>
  );
}
