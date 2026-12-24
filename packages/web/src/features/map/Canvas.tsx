import {
  Background,
  type Connection,
  ConnectionMode,
  Controls,
  type EdgeTypes,
  MiniMap,
  type NodeTypes,
  ReactFlow,
  useNodesState,
} from '@xyflow/react';
import { type KeyboardEvent, useEffect, useRef } from 'react';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import { enterGroup } from '../../state/navigate.ts';
import { go } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { BoxNodeView } from './BoxNode.tsx';
import { moveBox, putLink } from './edits.ts';
import { type BoxNode, type LineEdge, rectOf } from './flow.ts';
import { type Direction, neighbor } from './geometry.ts';
import { LineEdgeView } from './LineEdge.tsx';
import { FIT, MIN_ZOOM, useViewport } from './useViewport.ts';

const nodeTypes: NodeTypes = { box: BoxNodeView };
const edgeTypes: EdgeTypes = { line: LineEdgeView };
/** Dragging gives many moves. Save once the person stops. */
const SAVE_DELAY = 500;

interface CanvasProps {
  nodes: BoxNode[];
  edges: LineEdge[];
  viewId: string;
  /** The map is fitted to the window when this changes. */
  fitKey: string;
}

export function Canvas({ nodes: given, edges, viewId, fitKey }: CanvasProps) {
  const { index } = useWorkspace();
  const [nodes, setNodes, onNodesChange] = useNodesState<BoxNode>(given);
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => setNodes(given), [given, setNodes]);
  const { setMoved } = useViewport({ nodes: given, edges, fitKey, wrapper });

  const open = (id: string) => {
    const kind = index.byId.get(id)?.kind;
    if (kind === 'group') enterGroup(index, id);
    else go({ selection: { kind: 'box', id }, tool: kind === 'file' ? 'code' : null });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const node = event.target instanceof Element ? event.target.closest('.react-flow__node') : null;
    const id = node?.getAttribute('data-id');
    if (!id) return;
    if (event.key === 'Enter') open(id);
    else if (event.key === ' ') go({ selection: { kind: 'box', id } });
    else if (event.key.startsWith('Arrow')) {
      const boxes = nodes.map((n) => ({ id: n.id, ...rectOf(n) }));
      const next = neighbor(boxes, id, event.key as Direction);
      if (next)
        wrapper.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus();
    } else return;
    event.preventDefault();
  };

  const onConnect = async ({ source, target }: Connection) => {
    const reason = await ask({
      title: 'Connect these boxes',
      body: `${index.byId.get(source)?.title ?? source} to ${index.byId.get(target)?.title ?? target}`,
      confirm: 'Add line',
      input: { label: 'Why are they connected?', required: true },
    });
    if (reason !== null) editOverlay((overlay) => putLink(overlay, source, target, reason));
  };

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
        onNodeDragStop={(_event, node) =>
          editOverlay((overlay) => moveBox(overlay, viewId, node.id, node.position), SAVE_DELAY)
        }
        // Only a move by hand has an event.
        onMoveStart={(event) => event && setMoved(true)}
        onConnect={(connection) => void onConnect(connection)}
        isValidConnection={({ source, target }) => source !== target}
        connectionMode={ConnectionMode.Loose}
        nodeDragThreshold={4}
        minZoom={MIN_ZOOM}
        maxZoom={2}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        disableKeyboardA11y
        edgesFocusable={false}
        onlyRenderVisibleElements={given.length > 150}
      >
        <Background gap={24} size={1.5} />
        {given.length > 0 && (
          <>
            <Controls
              showInteractive={false}
              fitViewOptions={FIT}
              position="bottom-left"
              onZoomIn={() => setMoved(true)}
              onZoomOut={() => setMoved(true)}
              onFitView={() => setMoved(false)}
            />
            <MiniMap<BoxNode>
              pannable
              zoomable
              nodeBorderRadius={12}
              nodeColor={({ data }) =>
                data.change ? `var(--${data.change.status})` : 'var(--edge-strong)'
              }
            />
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
