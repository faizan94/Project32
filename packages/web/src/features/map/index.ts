import { ArrowLeftRight, Spline } from 'lucide-react';
import type { Feature } from '../../plugins/types.ts';
import { useMapActions } from './actions.ts';
import { ConnectionTool } from './ConnectionTool.tsx';
import { MapButton } from './MapButton.tsx';
import { MapCanvas } from './MapCanvas.tsx';
import { USES_TOOL, UsesLine, UsesTool } from './UsesTool.tsx';

export const map: Feature = {
  id: 'map',
  parts: [
    { id: 'map-button', slot: 'top-right', order: 5, Component: MapButton },
    { id: 'map-canvas', slot: 'main', Component: MapCanvas },
    { id: 'map-uses', slot: 'inspector-actions', order: 90, Component: UsesLine },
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
      when: ({ target }) => target.kind === 'box',
      Panel: UsesTool,
    },
  ],
  useActions: useMapActions,
};
