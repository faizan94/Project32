import { ArrowLeftRight, Spline } from 'lucide-react';
import type { Feature } from '../../plugins/types.ts';
import { useMapActions } from './actions.ts';
import { ConnectionTool } from './ConnectionTool.tsx';
import { FloorSwitch } from './FloorSwitch.tsx';
import { MapCanvas } from './MapCanvas.tsx';
import { SummaryButton } from './SummaryButton.tsx';
import { USES_TOOL, UsesLine, UsesTool } from './UsesTool.tsx';

export const map: Feature = {
  id: 'map',
  parts: [
    { id: 'map-canvas', slot: 'main', Component: MapCanvas },
    { id: 'map-summary', slot: 'inspector-actions', order: 10, Component: SummaryButton },
    { id: 'map-uses', slot: 'inspector-actions', order: 90, Component: UsesLine },
    { id: 'map-floors', slot: 'top-center', Component: FloorSwitch },
  ],
  tools: [
    {
      id: 'connection',
      title: 'Connection',
      icon: Spline,
      order: 0,
      when: ({ target }) => target.kind === 'line',
      Panel: ConnectionTool,
    },
    {
      id: USES_TOOL,
      title: 'Uses',
      icon: ArrowLeftRight,
      order: 25,
      when: ({ target }) => target.kind === 'box' && target.box.kind !== 'goal' && !target.path,
      Panel: UsesTool,
    },
  ],
  useActions: useMapActions,
};
