import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { useMemo, useState } from 'react';
import { Button } from '../../design/Button.tsx';
import { useAllMarks } from '../../plugins/registry.tsx';
import type { SlotProps } from '../../plugins/types.ts';
import { useIsNarrow } from '../../state/narrow.ts';
import { BUSINESS_VIEW } from '../../state/parts.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { Canvas } from './Canvas.tsx';
import './map.css';
import { useDrawing } from './useDrawing.ts';
import { usePartsView } from './useView.ts';

/** The parts a point is about, on the map that Home shows. */
export function PartsMap(props: SlotProps['parts-map']) {
  const narrow = useIsNarrow();
  const [isOpen, setIsOpen] = useState(false);
  const { partsView } = useWorkspace();
  const names = partsView.boxes.filter(({ id }) => props.partIds.includes(id));
  const text = names.map(({ title }) => title).join(', ');
  return (
    <section aria-label={`Boxes: ${text || 'none'}`} className="border-t border-edge">
      {narrow && (
        <div className="flex items-center gap-2 px-3 py-1">
          <p className="min-w-0 flex-1 truncate text-soft" title={text}>
            {text}
          </p>
          <Button variant="ghost" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? 'Hide map' : 'Show map'}
          </Button>
        </div>
      )}
      {(!narrow || isOpen) && (
        <div className="relative isolate h-65">
          <ReactFlowProvider>
            <Drawing {...props} />
          </ReactFlowProvider>
        </div>
      )}
    </section>
  );
}

function Drawing({ partIds, failed }: SlotProps['parts-map']) {
  const view = usePartsView();
  const all = useAllMarks(view.boxes);
  const marks = useMemo(
    () => [...all.map(({ signs }) => ({ signs })), { signs: {}, highlight: partIds, failed }],
    [all, partIds, failed],
  );
  const { nodes, edges } = useDrawing({
    id: BUSINESS_VIEW,
    view,
    fitKey: BUSINESS_VIEW,
    marks,
    selection: null,
  });
  return (
    <Canvas
      nodes={nodes}
      frames={[]}
      edges={edges}
      viewId={BUSINESS_VIEW}
      fitKey="strip"
      readOnly
    />
  );
}
