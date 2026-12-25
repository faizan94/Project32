import type { Floor } from '@p32/core';
import {
  ArrowUp,
  FileCode2,
  Folder,
  Layers,
  Maximize,
  Pencil,
  RefreshCw,
  RotateCcw,
  Shapes,
  Text,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { refreshAll } from '../../api/queries.ts';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import type { Action } from '../../plugins/types.ts';
import { goUp, placeForFloor, revealBox } from '../../state/navigate.ts';
import { go, usePlace } from '../../state/place.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { askText } from './askText.ts';
import { resetPositions } from './edits.ts';
import { lineActions } from './lineActions.ts';
import { requestFit, requestView } from './requests.ts';
import { useViewOrNull } from './useView.ts';

const floors: { value: Floor; label: string; title: string }[] = [
  { value: 'business', label: 'Business', title: 'Show the parts of the product' },
  { value: 'architecture', label: 'Architecture', title: 'Show the folders' },
  { value: 'code', label: 'Code', title: 'Show the files' },
];
const icons = { goal: Shapes, part: Shapes, group: Folder, file: FileCode2 };

const zooming: Action[] = [
  {
    id: 'fit',
    title: 'Fit map in window',
    group: 'Map',
    keywords: 'zoom view center',
    icon: Maximize,
    phrases: ['fit the map', 'show everything', 'show the whole map'],
    run: requestFit,
  },
  {
    id: 'zoom-in',
    title: 'Zoom in',
    group: 'Map',
    keywords: 'bigger closer',
    icon: ZoomIn,
    phrases: ['closer', 'bigger'],
    run: () => requestView('in'),
  },
  {
    id: 'zoom-out',
    title: 'Zoom out',
    group: 'Map',
    keywords: 'smaller',
    icon: ZoomOut,
    phrases: ['smaller'],
    run: () => requestView('out'),
  },
];

export function useMapActions(): Action[] {
  const workspace = useWorkspaceOrNull();
  const place = usePlace();
  const target = useTarget();
  const open = useViewOrNull();
  // A change has its own page, so there is no map to move on.
  if (!workspace || place.reviewId) return [];
  const { index, map, overlay } = workspace;

  const actions: Action[] = [
    ...floors.map(({ value, label, title }) => ({
      id: `floor-${value}`,
      title,
      group: 'Map',
      keywords: 'switch floor map',
      phrases: [
        `${label} floor`,
        `${label} level`,
        ...(value === 'business' ? ['open the map'] : []),
      ],
      icon: Layers,
      run: () => go(placeForFloor(index, value, usePlace.getState())),
    })),
    ...(open ? zooming : []),
    {
      id: 'refresh',
      title: 'Read the code again',
      group: 'Map',
      keywords: 'refresh reload',
      icon: RefreshCw,
      phrases: ['refresh', 'reload'],
      run: refreshAll,
    },
  ];
  if (open && place.floor !== 'business') {
    const run = () => goUp(index, usePlace.getState());
    actions.push({
      id: 'up',
      title: 'Go up one level',
      group: 'Map',
      keywords: 'back parent',
      hint: 'Backspace',
      phrases: ['go up', 'go back up', 'up'],
      icon: ArrowUp,
      run,
    });
  }
  if (open && overlay.positions[open.id] && !open.view.frames) {
    const run = () => void askReset(open.id);
    actions.push({
      id: 'reset-layout',
      title: 'Reset positions here',
      group: 'Map',
      keywords: 'layout arrange',
      icon: RotateCcw,
      run,
    });
  }
  if (target?.kind === 'box' && target.box.kind !== 'part') {
    const { box } = target;
    actions.push(
      {
        id: 'rename',
        title: `Rename ${box.title}`,
        group: 'Selected part',
        keywords: 'title name',
        icon: Pencil,
        run: () => void askText(box, 'titles'),
      },
      {
        id: 'summary',
        title: `Describe ${box.title}`,
        group: 'Selected part',
        keywords: 'summary text',
        icon: Text,
        run: () => void askText(box, 'summaries'),
      },
    );
  }
  if (open) actions.push(...lineActions(index, open.view));
  for (const box of map.boxes) {
    actions.push({
      id: `go-${box.id}`,
      boxId: box.id,
      title: box.title,
      group: 'Go to',
      detail: box.path.includes('~') ? '' : box.path,
      icon: icons[box.kind],
      run: () => revealBox(index, box.id),
    });
  }
  return actions;
}

async function askReset(viewId: string): Promise<void> {
  const yes = await ask({
    title: 'Reset positions?',
    body: 'Parts you moved in this view go back to the automatic layout.',
    confirm: 'Reset',
    danger: true,
  });
  if (yes === null) return;
  editOverlay((overlay) => resetPositions(overlay, viewId));
  // The boxes move in the next step.
  setTimeout(requestFit);
}
