import type { Box } from '@p32/core';
import { CircleAlert, Plus, Target } from 'lucide-react';
import { useMemo } from 'react';
import type { Action, Feature, Marks } from '../../plugins/types.ts';
import { usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { BoxGoalsTool } from './BoxGoalsTool.tsx';
import { GoalCanvas } from './GoalCanvas.tsx';
import { editGoal, GoalDialog } from './GoalDialog.tsx';
import { affectedGoals, boxesOfGoal } from './goals.ts';
import { GoalTool } from './GoalTool.tsx';

const useGoalActions = (): Action[] => [
  {
    id: 'add-goal',
    title: 'Add goal',
    group: 'Map',
    keywords: 'new business why',
    icon: Plus,
    run: () => editGoal(null),
  },
];

function useGoalMarks(boxes: Box[]): Marks {
  const workspace = useWorkspace();
  const selection = usePlace((place) => place.selection);
  return useMemo(() => {
    const signs: Marks['signs'] = {};
    for (const id of affectedGoals(workspace)) {
      signs[id] = [
        { id: 'affected', label: 'Touched by this change', icon: CircleAlert, tone: 'changed' },
      ];
    }
    const chosen = selection?.kind === 'box' ? workspace.index.byId.get(selection.id) : undefined;
    if (chosen?.kind !== 'goal' || boxes.some((box) => box.kind === 'goal')) return { signs };
    const highlight = boxesOfGoal(workspace, chosen.id, boxes);
    for (const id of highlight) {
      signs[id] = [
        { id: 'goal', label: `Carries out: ${chosen.title}`, icon: Target, tone: 'accent' },
      ];
    }
    return { signs, highlight };
  }, [workspace, selection, boxes]);
}

export const goals: Feature = {
  id: 'goals',
  tools: [
    {
      id: 'goal',
      title: 'Goal',
      icon: Target,
      order: 5,
      when: ({ target }) => target.kind === 'box' && target.box.kind === 'goal',
      Panel: GoalTool,
    },
    {
      id: 'goals',
      title: 'Goals',
      icon: Target,
      order: 55,
      when: ({ target }) => target.kind === 'box' && target.box.kind !== 'goal' && !target.path,
      Panel: BoxGoalsTool,
    },
  ],
  parts: [
    { id: 'goal-canvas', slot: 'canvas', Component: GoalCanvas },
    { id: 'goal-dialog', slot: 'overlay', Component: GoalDialog },
  ],
  useActions: useGoalActions,
  useMarks: useGoalMarks,
};
