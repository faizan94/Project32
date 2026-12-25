import { type Box, filesUnder, type MapIndex, type Part, partOf, REST_PART } from '@p32/core';
import { HardHat, Pencil, Plus, Shapes, Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import type { Action, Feature, Marks } from '../../plugins/types.ts';
import { go, usePlace } from '../../state/place.ts';
import { useTarget, useWorkspace } from '../../state/workspace.ts';
import { ownMark } from './edits.ts';
import { FoldersNote } from './FoldersNote.tsx';
import { PartsDialog } from './PartsDialog.tsx';
import { PartTool } from './PartTool.tsx';
import { usePartsDialog } from './store.ts';

const PART_TOOL = 'part';

function usePartActions(): Action[] {
  const target = useTarget();
  const inReview = usePlace((place) => place.reviewId !== null);
  if (inReview) return [];
  const actions: Action[] = [
    {
      id: 'draft-parts',
      title: 'Let the AI name the parts',
      group: 'Map',
      keywords: 'draft product business again',
      icon: Sparkles,
      run: () => usePartsDialog.setState({ open: 'draft' }),
    },
    {
      id: 'add-part',
      title: 'Add a part',
      group: 'Map',
      keywords: 'new product business',
      icon: Plus,
      run: () => usePartsDialog.setState({ open: 'add' }),
    },
  ];
  if (target?.kind === 'box' && target.box.kind === 'part' && target.box.id !== REST_PART)
    actions.push({
      id: 'edit-part',
      title: `Edit ${target.box.title}`,
      group: 'Selected part',
      keywords: 'rename describe folders engineer delete',
      icon: Pencil,
      run: () => go({ tool: PART_TOOL }),
    });
  return actions;
}

const isPart = ({ kind }: Box): boolean => kind === 'part';

/** Boxes of folders and files that belong to a part, fully or with something inside them. */
const boxesOf = (boxes: Box[], index: MapIndex, parts: Part[], partId: string): string[] =>
  boxes
    .filter((box) =>
      (box.kind === 'file' ? [box] : filesUnder(index, box.id)).some(
        ({ path }) => (partOf(parts, path)?.id ?? REST_PART) === partId,
      ),
    )
    .map(({ id }) => id);

function usePartMarks(boxes: Box[]): Marks {
  const { index, parts } = useWorkspace();
  const selection = usePlace((place) => place.selection);
  return useMemo(() => {
    const signs: Marks['signs'] = {};
    for (const { id, risky } of parts.map(ownMark))
      if (risky)
        signs[id] = [
          { id: 'engineer', label: 'Needs an engineer', icon: HardHat, tone: 'changed' },
        ];
    const chosen = selection?.kind === 'box' ? index.byId.get(selection.id) : undefined;
    // Below the parts, a selected part shows which boxes are its own.
    if (!chosen || !isPart(chosen) || boxes.some(isPart)) return { signs };
    return { signs, highlight: boxesOf(boxes, index, parts, chosen.id) };
  }, [index, parts, selection, boxes]);
}

export const parts: Feature = {
  id: 'parts',
  tools: [
    {
      id: PART_TOOL,
      title: 'Part',
      icon: Shapes,
      order: 5,
      when: ({ target }) => target.kind === 'box' && isPart(target.box),
      Panel: PartTool,
    },
  ],
  parts: [
    { id: 'parts-note', slot: 'canvas', Component: FoldersNote },
    { id: 'parts-dialog', slot: 'overlay', Component: PartsDialog },
  ],
  useActions: usePartActions,
  useMarks: usePartMarks,
};
