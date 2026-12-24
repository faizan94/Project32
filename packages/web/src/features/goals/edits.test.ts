import { emptyOverlay } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { goalBox, linkGoal, putGoal, removeGoal, unlinkGoal } from './edits.ts';

const goal = goalBox('1', 'Pay per use', '');

describe('goal edits', () => {
  it('adds once and updates in place', () => {
    const overlay = putGoal(putGoal(emptyOverlay(), goal), { ...goal, title: 'New' });
    expect(overlay.goals.map(({ title }) => title)).toEqual(['New']);
  });
  it('links a box only once', () => {
    const linked = linkGoal(linkGoal(emptyOverlay(), goal.id, 'group:a'), goal.id, 'group:a');
    expect(linked.links).toHaveLength(1);
    expect(unlinkGoal(linked, goal.id, 'group:a').links).toEqual([]);
  });
  it('removes the lines of a goal with it', () => {
    const overlay = removeGoal(
      linkGoal(putGoal(emptyOverlay(), goal), goal.id, 'group:a'),
      goal.id,
    );
    expect(overlay).toEqual(emptyOverlay());
  });
});
