import { ROOT_ID } from '@p32/core';
import {
  ArrowUp,
  Contrast,
  FileCode2,
  Folder,
  Info,
  Layers,
  Maximize,
  Pencil,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  Text,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { refreshAll } from '../../api/queries.ts';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import type { Action } from '../../plugins/types.ts';
import { goUp, placeForFloor, revealBox } from '../../state/navigate.ts';
import { go, usePlace } from '../../state/place.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { askText } from './askText.ts';
import { describeBoxes, groupsToDescribe } from './describe.ts';
import { resetPositions } from './edits.ts';
import { toggleFade, useFade } from './fade.ts';
import { floors } from './floors.ts';
import { toggleLegend, useLegendOpen } from './Legend.tsx';
import { lineActions } from './lineActions.ts';
import { requestFit, requestView } from './requests.ts';
import { useViewOrNull } from './useView.ts';

const icons = { goal: Target, group: Folder, file: FileCode2 };

export function useMapActions(): Action[] {
  const workspace = useWorkspaceOrNull();
  const place = usePlace();
  const target = useTarget();
  const open = useViewOrNull();
  const { ready, model } = useAi();
  const isLegendOpen = useLegendOpen();
  const fades = useFade((state) => state.on);
  if (!workspace || !open) return [];
  const { index, map, overlay } = workspace;

  const actions: Action[] = [
    ...floors.map(({ value, label, hint }) => ({
      id: `floor-${value}`,
      title: `Show ${label.toLowerCase()} floor`,
      group: 'Map',
      keywords: `switch ${hint}`,
      phrases: [`${label} floor`, `${label} level`],
      icon: Layers,
      run: () => go(placeForFloor(index, value, usePlace.getState())),
    })),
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
    {
      id: 'refresh',
      title: 'Read the code again',
      group: 'Map',
      keywords: 'refresh reload',
      icon: RefreshCw,
      phrases: ['refresh', 'reload'],
      run: refreshAll,
    },
    {
      id: 'legend',
      title: isLegendOpen ? 'Close the legend' : 'Show the legend',
      group: 'Map',
      keywords: 'lines colors meaning help',
      icon: Info,
      run: toggleLegend,
    },
  ];
  if (workspace.review) {
    actions.push({
      id: 'fade',
      title: fades ? 'Show all boxes bright' : 'Fade what did not change',
      group: 'Map',
      keywords: 'review unchanged dim highlight',
      icon: Contrast,
      run: toggleFade,
    });
  }
  if (ready && groupsToDescribe(open.view).length > 0) {
    actions.push({
      id: 'describe-view',
      title: 'Describe these boxes',
      group: 'Map',
      keywords: 'ai summary one line',
      icon: Sparkles,
      phrases: ['describe the map', 'describe the boxes'],
      askFirst: 'Shall the AI write one line on each box here?',
      run: () => void describeBoxes(open.id, open.view, model),
    });
  }
  if (place.floor !== 'business' && place.viewId !== ROOT_ID) {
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
  if (overlay.positions[open.id] && !open.view.frames) {
    const run = () => void askReset(open.id);
    actions.push({
      id: 'reset-layout',
      title: 'Reset box positions here',
      group: 'Map',
      keywords: 'layout arrange',
      icon: RotateCcw,
      run,
    });
  }
  if (target?.kind === 'box' && target.box.kind !== 'goal') {
    const { box } = target;
    actions.push(
      {
        id: 'rename',
        title: `Rename ${box.title}`,
        group: 'Selected box',
        keywords: 'title name',
        icon: Pencil,
        run: () => void askText(box, 'titles'),
      },
      {
        id: 'summary',
        title: `Describe ${box.title}`,
        group: 'Selected box',
        keywords: 'summary text',
        icon: Text,
        run: () => void askText(box, 'summaries'),
      },
    );
  }
  actions.push(...lineActions(index, open.view, target?.kind === 'box' ? target.box.id : null));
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
    body: 'Boxes you moved in this view go back to the automatic layout.',
    confirm: 'Reset',
    danger: true,
  });
  if (yes === null) return;
  editOverlay((overlay) => resetPositions(overlay, viewId));
  requestFit();
}
