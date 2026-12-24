import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { useMemo } from 'react';
import { useAllMarks } from '../../plugins/registry.tsx';
import type { SlotProps } from '../../plugins/types.ts';
import { BUSINESS_VIEW } from '../../state/parts.ts';
import { Canvas } from './Canvas.tsx';
import './map.css';
import { useDrawing } from './useDrawing.ts';
import { usePartsView } from './useView.ts';

/** The map that Home shows, to look at only. */
export function PartsMap({ partIds, failed }: SlotProps['parts-map']) {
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
    <ReactFlowProvider>
      <Canvas
        nodes={nodes}
        frames={[]}
        edges={edges}
        viewId={BUSINESS_VIEW}
        fitKey={BUSINESS_VIEW}
        readOnly
      />
    </ReactFlowProvider>
  );
}
