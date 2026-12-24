import { type Box, goalsFor, ownerOf, realizedBy, related } from '@p32/core';
import type { Workspace } from '../../state/workspace.ts';

/** Goals that the change under review touches, through any box that carries them out. */
export function affectedGoals({ map, index, review }: Workspace): Set<string> {
  const owners = new Set(review?.diff.files.map((file) => ownerOf(index, file.path)));
  return new Set([...owners].flatMap((id) => goalsFor(map, index, id)).map((goal) => goal.id));
}

/** Boxes on screen that carry out a goal, themselves or through something inside or around them. */
export function boxesOfGoal({ map, index }: Workspace, goalId: string, boxes: Box[]): string[] {
  const linked = realizedBy(map, goalId);
  return boxes
    .filter((box) => linked.some((id) => related(index, id, box.id)))
    .map((box) => box.id);
}
