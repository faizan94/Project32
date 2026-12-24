import { ArrowLeftRight, Spline } from 'lucide-react';
import type { Feature } from '../../plugins/types.ts';
import { useMapActions } from './actions.ts';
import { ConnectionTool } from './ConnectionTool.tsx';
import { MapCanvas } from './MapCanvas.tsx';
import { PartsMap } from './PartsMap.tsx';
import { USES_TOOL, UsesLine, UsesTool } from './UsesTool.tsx';

export const map: Feature = {
  id: 'map',
  parts: [
    { id: 'map-canvas', slot: 'main', Component: MapCanvas },
    { id: 'map-uses', slot: 'inspector-actions', order: 90, Component: UsesLine },
    { id: 'map-parts', slot: 'parts-map', Component: PartsMap },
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
      when: ({ target }) => target.kind === 'box' && !target.path,
      Panel: UsesTool,
    },
  ],
  useActions: useMapActions,
};
