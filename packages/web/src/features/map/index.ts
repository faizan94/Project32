import { Spline } from 'lucide-react';
import type { Feature } from '../../plugins/types.ts';
import { useMapActions } from './actions.ts';
import { ConnectionTool } from './ConnectionTool.tsx';
import { FloorSwitch } from './FloorSwitch.tsx';
import { MapCanvas } from './MapCanvas.tsx';

export const map: Feature = {
  id: 'map',
  parts: [
    { id: 'map-canvas', slot: 'main', Component: MapCanvas },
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
  ],
  useActions: useMapActions,
};
