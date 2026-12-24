import { type Box, ROOT_ID } from '@p32/core';
import {
  ArrowUp,
  FileCode2,
  Folder,
  Layers,
  Maximize,
  Pencil,
  RefreshCw,
  RotateCcw,
  Target,
  Text,
} from 'lucide-react';
import { refreshAll } from '../../api/queries.ts';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import type { Action } from '../../plugins/types.ts';
import { goUp, placeForFloor, revealBox } from '../../state/navigate.ts';
import { go, usePlace } from '../../state/place.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { BUSINESS_VIEW, resetPositions, setText } from './edits.ts';
import { requestFit } from './fit.ts';
import { floors } from './floors.ts';

const icons = { goal: Target, group: Folder, file: FileCode2 };

export function useMapActions(): Action[] {
  const workspace = useWorkspaceOrNull();
  const place = usePlace();
  const target = useTarget();
  if (!workspace) return [];
  const { index, map, overlay } = workspace;
  const viewId = place.floor === 'business' ? BUSINESS_VIEW : place.viewId;

  const actions: Action[] = [
    ...floors.map(({ value, label, hint }) => ({
      id: `floor-${value}`,
      title: `Show ${label.toLowerCase()} floor`,
      group: 'Map',
      keywords: `switch ${hint}`,
      icon: Layers,
      run: () => go(placeForFloor(index, value, usePlace.getState())),
    })),
    {
      id: 'fit',
      title: 'Fit map in window',
      group: 'Map',
      keywords: 'zoom view center',
      icon: Maximize,
      run: requestFit,
    },
    {
      id: 'refresh',
      title: 'Read the code again',
      group: 'Map',
      keywords: 'refresh reload',
      icon: RefreshCw,
      run: refreshAll,
    },
  ];
  if (place.floor !== 'business' && place.viewId !== ROOT_ID) {
    const run = () => goUp(index, usePlace.getState());
    actions.push({
      id: 'up',
      title: 'Go up one level',
      group: 'Map',
      keywords: 'back parent',
      hint: 'Backspace',
      icon: ArrowUp,
      run,
    });
  }
  if (overlay.positions[viewId]) {
    const run = () => void askReset(viewId);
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
  for (const box of map.boxes) {
    actions.push({
      id: `go-${box.id}`,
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

async function askText(box: Box, field: 'titles' | 'summaries'): Promise<void> {
  const isTitle = field === 'titles';
  const text = await ask({
    title: isTitle ? 'Rename box' : 'Describe box',
    body: isTitle ? 'Only the name on the map changes, not the code.' : undefined,
    confirm: 'Save',
    input: {
      label: isTitle ? 'Name (empty goes back to the original)' : 'What is it for?',
      initial: isTitle ? box.title : box.summary,
    },
  });
  if (text !== null) editOverlay((overlay) => setText(overlay, field, box.id, text));
}
