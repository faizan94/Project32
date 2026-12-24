import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { realizedBy } from '@p32/core';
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
import { BUSINESS_VIEW } from './edits.ts';
import { DescribeButton } from './DescribeButton.tsx';
import { outsideOf } from './connections.ts';
import { brightBoxes, useFade } from './fade.ts';
import { toEdges, toFrames, toNodes } from './flow.ts';
import { Legend } from './Legend.tsx';
import './map.css';
import { useShape } from './shape.ts';
import { useLayout } from './useLayout.ts';
import { useMapKeys } from './useMapKeys.ts';
import { useRepairedPlace } from './useRepairedPlace.ts';
import { useView } from './useView.ts';

/** Turns the current view into nodes and edges. Canvas draws them. */
export function MapCanvas() {
  useMapKeys();
  useRepairedPlace();
  const { map, index, overlay, review } = useWorkspace();
  const selection = usePlace((place) => place.selection);
  const floor = usePlace((place) => place.floor);
  const { id, view } = useView();
  const fitKey = `${id}|${review?.state.review.id ?? ''}`;
  const shape = useShape(review !== undefined);
  const { result: layout, error, retry } = useLayout(view, shape, fitKey);
  const covered = useCoveredWidth();
  const fades = useFade((state) => state.on);
  const bright = useMemo(() => (review ? brightBoxes(view, review.diff) : null), [view, review]);
  const shownBright = fades ? bright : null;
  const marks = useAllMarks(view.boxes);
  const outside = useMemo(() => outsideOf(map, index, view), [map, index, view]);
  const carriedBy = useMemo(
    () =>
      new Map(
        view.boxes
          .filter(({ kind }) => kind === 'goal')
          .map(({ id: goalId }) => [
            goalId,
            realizedBy(map, goalId).flatMap((boxId) => index.byId.get(boxId)?.title ?? []),
          ]),
      ),
    [map, index, view],
  );
  const hasNoFolders = floor === 'architecture' && index.byId.size > 1 && !holdsFolders(index, id);
  const nodes = layout
    ? toNodes({
        view,
        automatic: layout.positions,
        saved: view.frames ? {} : (overlay.positions[id] ?? {}),
        marks,
        selection,
        diff: review?.diff,
        bright: shownBright,
        aiSummaries: overlay.aiSummaries,
        outside,
        carriedBy,
      })
    : [];
  const edges = layout ? toEdges({ view, selection, nodes, layout, bright: shownBright }) : [];
  return (
    <ReactFlowProvider>
      {!layout && !error && view.boxes.length > 0 && (
        <div className="appear-late absolute inset-x-0 top-[20vh] z-10">
          <Loading label="Placing the boxes" />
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
          <Empty title="This folder has no subfolders. See its files on the Code floor.">
            <Button
              variant="primary"
              onClick={() => go(placeForFloor(index, 'code', usePlace.getState()))}
            >
              Show the Code floor
            </Button>
          </Empty>
        </div>
      )}
      {view.boxes.length === 0 && id !== BUSINESS_VIEW && !hasNoFolders && (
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
      <Canvas
        nodes={nodes}
        frames={layout ? toFrames(view, layout) : []}
        edges={edges}
        viewId={id}
        fitKey={fitKey}
      />
      <div
        style={{ right: covered }}
        className="@container pointer-events-none absolute top-0 left-0 z-10"
      >
        <div className="flex items-start justify-between gap-3 p-3 *:pointer-events-auto">
          <Breadcrumbs />
          <div data-over-map className="ml-auto shrink-0">
            <DescribeButton id={id} view={view} />
          </div>
        </div>
      </div>
      {id !== BUSINESS_VIEW && nodes.length > 0 && (
        <div
          data-over-map
          // Leaves room for the buttons, the minimap and the inspector.
          style={{ maxWidth: `min(42rem, calc(100% - 14rem - ${covered}px))` }}
          className="absolute bottom-3.75 left-14 z-10"
        >
          <Legend
            hasQuietLines={view.frames !== undefined}
            canFade={bright !== null && bright.size < view.boxes.length}
          />
        </div>
      )}
      <Slot name="canvas" props={{}} />
    </ReactFlowProvider>
  );
}
