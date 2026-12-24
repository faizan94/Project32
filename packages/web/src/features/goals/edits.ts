import { type Box, lineId, type Overlay } from '@p32/core';

export const goalBox = (id: string, title: string, summary: string): Box => ({
  id: `goal:${id}`,
  floor: 'business',
  kind: 'goal',
  parentId: null,
  title,
  summary,
  path: '',
  fileCount: 0,
  lineCount: 0,
});

/** Adds a goal, or replaces the one with the same id. */
export function putGoal(overlay: Overlay, goal: Box): Overlay {
  const known = overlay.goals.some(({ id }) => id === goal.id);
  return {
    ...overlay,
    goals: known
      ? overlay.goals.map((old) => (old.id === goal.id ? goal : old))
      : [...overlay.goals, goal],
  };
}

/** Removes a goal with everything that points to it: lines, and notes on the goal or on those lines. */
export function removeGoal(overlay: Overlay, goalId: string): Overlay {
  const gone = new Set([goalId]);
  for (const line of overlay.links)
    if (line.from === goalId || line.to === goalId) gone.add(line.id);
  return {
    ...overlay,
    goals: overlay.goals.filter(({ id }) => id !== goalId),
    links: overlay.links.filter(({ id }) => !gone.has(id)),
    notes: overlay.notes.filter(({ targetId }) => !gone.has(targetId)),
  };
}

/** Says that a box carries out a goal. */
export function linkGoal(overlay: Overlay, goalId: string, boxId: string): Overlay {
  const id = lineId(goalId, boxId, 'realizes');
  if (overlay.links.some((line) => line.id === id)) return overlay;
  return {
    ...overlay,
    links: [...overlay.links, { id, from: goalId, to: boxId, kind: 'realizes', weight: 1 }],
  };
}

export const unlinkGoal = (overlay: Overlay, goalId: string, boxId: string): Overlay => ({
  ...overlay,
  links: overlay.links.filter((line) => line.id !== lineId(goalId, boxId, 'realizes')),
});
