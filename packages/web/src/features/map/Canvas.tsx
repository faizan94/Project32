import {
  Background,
  ControlButton,
  Controls,
  type EdgeTypes,
  type NodeTypes,
  ReactFlow,
  useNodesState,
} from '@xyflow/react';
import { Maximize } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef } from 'react';
import { editOverlay } from '../../api/overlay.ts';
import { enterGroup, placeOfPart } from '../../state/navigate.ts';
import { go } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { BoxNodeView } from './BoxNode.tsx';
import { savePositions } from './edits.ts';
import {
  type BoxNode,
  type FrameNode,
  isBox,
  type LineEdge,
  type MapNode,
  rectOf,
} from './flow.ts';
import { FrameNodeView } from './FrameNode.tsx';
import { type Direction, neighbor } from './geometry.ts';
import { isBoxKey } from './keys.ts';
import { LineEdgeView } from './LineEdge.tsx';
import { separate } from './placing.ts';
import { requestFit } from './requests.ts';
import { MAX_ZOOM, MIN_ZOOM, useViewport } from './useViewport.ts';

const nodeTypes: NodeTypes = { box: BoxNodeView, frame: FrameNodeView };
const edgeTypes: EdgeTypes = { line: LineEdgeView };
/** Dragging gives many moves. Save once the person stops. */
const SAVE_DELAY = 500;

interface CanvasProps {
  nodes: BoxNode[];
  /** With frames, boxes stay where the layout puts them. */
  frames: FrameNode[];
  edges: LineEdge[];
  viewId: string;
  /** The map is fitted to the window when this changes. */
  fitKey: string;
  /** Only to look at: no selecting, opening or moving. */
  readOnly?: boolean;
}

export function Canvas({
  nodes: boxes,
  frames,
  edges,
  viewId,
  fitKey,
  readOnly = false,
}: CanvasProps) {
  const given = useMemo((): MapNode[] => [...frames, ...boxes], [frames, boxes]);
  const { index, parts } = useWorkspace();
  const [nodes, setNodes, onNodesChange] = useNodesState<MapNode>(given);
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => setNodes(given), [given, setNodes]);
  const lit = readOnly ? boxes.filter((node) => node.data.lit) : [];
  // To look at only, the boxes it is about are shown as large as possible.
  const { setMoved } = useViewport({
    nodes: lit.length > 0 ? lit : given,
    edges,
    fitKey,
    wrapper,
  });

  const open = (id: string) => {
    const kind = index.byId.get(id)?.kind;
    if (kind === 'group') enterGroup(index, id);
    else if (kind === 'part')
      go(
        placeOfPart(
          index,
          id,
          parts.find((part) => part.id === id),
        ),
      );
    else go({ selection: { kind: 'box', id }, tool: kind === 'file' ? 'code' : null });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const node = event.target instanceof Element ? event.target.closest('.react-flow__node') : null;
    const id = node?.getAttribute('data-id');
    if (!id || !isBoxKey(event.key)) return;
    if (event.key === 'Enter') open(id);
    else if (event.key === ' ') go({ selection: { kind: 'box', id } });
    else {
      const rects = nodes.filter(isBox).map((n) => ({ id: n.id, ...rectOf(n) }));
      const next = neighbor(rects, id, event.key as Direction);
      if (next)
        wrapper.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus();
    }
    event.preventDefault();
  };

  /** Saves every box in the view, so a later change of the layout cannot mix with a dragged box. */
  const onDrop = (dropped: MapNode) => {
    if (!isBox(dropped)) return;
    const others = nodes.filter(isBox).filter((node) => node.id !== dropped.id);
    // The dropped box comes last, so it makes room and the others stay.
    const places = separate([...others, dropped].map((node) => ({ id: node.id, ...rectOf(node) })));
    editOverlay((overlay) => savePositions(overlay, viewId, places), SAVE_DELAY);
  };

  if (readOnly)
    return (
      <div ref={wrapper} className="absolute inset-0">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          // The wheel scrolls the page.
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
          preventScrolling={false}
          disableKeyboardA11y
        />
      </div>
    );
  return (
    <div ref={wrapper} className="absolute inset-0" onKeyDown={onKeyDown}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_event, node) => {
          go({ selection: { kind: 'box', id: node.id } });
          catchSecondClick(wrapper.current, () => open(node.id));
        }}
        onNodeDoubleClick={(_event, node) => open(node.id)}
        onEdgeClick={(_event, edge) => go({ selection: { kind: 'line', id: edge.id } })}
        onPaneClick={() => go({ selection: null })}
        onNodeDragStop={(_event, node) => onDrop(node)}
        // Only a move by hand has an event.
        onMoveStart={(event) => event && setMoved(true)}
        nodesConnectable={false}
        nodesDraggable={frames.length === 0}
        nodeDragThreshold={4}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        disableKeyboardA11y
        edgesFocusable={false}
        onlyRenderVisibleElements={boxes.length > 150}
      >
        <Background gap={24} size={1.5} />
        {boxes.length > 0 && (
          <>
            <Controls
              showInteractive={false}
              showFitView={false}
              position="bottom-left"
              onZoomIn={() => setMoved(true)}
              onZoomOut={() => setMoved(true)}
            >
              {/* Our own fit knows what the inspector covers. */}
              <ControlButton
                title="Fit map in window"
                aria-label="Fit map in window"
                onClick={requestFit}
              >
                <Maximize aria-hidden />
              </ControlButton>
            </Controls>
          </>
        )}
      </ReactFlow>
    </div>
  );
}

/**
 * The first click can open the inspector under the pointer. The second click of a double click
 * then lands on the inspector, so it is caught here and still counts for the box.
 */
function catchSecondClick(map: HTMLElement | null, onSecond: () => void): void {
  const onClick = (event: MouseEvent) => {
    const onMap = event.target instanceof Node && map?.contains(event.target);
    if (event.detail !== 2 || onMap) return;
    event.stopPropagation();
    event.preventDefault();
    onSecond();
  };
  window.addEventListener('click', onClick, { capture: true, once: true });
}
