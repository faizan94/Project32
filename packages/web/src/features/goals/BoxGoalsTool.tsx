import { goalsFor, realizedBy } from '@p32/core';
import { Plus, Target } from 'lucide-react';
import { editOverlay } from '../../api/overlay.ts';
import { Button } from '../../design/Button.tsx';
import { Select } from '../../design/Field.tsx';
import { Empty } from '../../design/States.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import { revealBox } from '../../state/navigate.ts';
import { linkGoal } from './edits.ts';
import { editGoal } from './GoalDialog.tsx';

/** The goals a box works for. */
export function BoxGoalsTool({ target, workspace }: ToolProps) {
  if (target.kind !== 'box') return null;
  const { map, index, overlay } = workspace;
  const { box } = target;
  const goals = goalsFor(map, index, box.id);
  const free = overlay.goals.filter((goal) => !realizedBy(map, goal.id).includes(box.id));
  return (
    <div className="space-y-4 p-4">
      {goals.length === 0 ? (
        <Empty title="No goal yet">Nobody said why this box exists. Link it to a goal.</Empty>
      ) : (
        <ul>
          {goals.map((goal) => (
            <li key={goal.id}>
              <button
                type="button"
                onClick={() => revealBox(index, goal.id)}
                className="flex w-full items-start gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-hover"
              >
                <Target size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0">
                  <span className="block font-medium">{goal.title}</span>
                  <span className="block text-soft">{goal.summary}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        {free.length > 0 && (
          <Select
            aria-label="Link to a goal"
            value=""
            onChange={(event) => {
              const goalId = event.target.value;
              editOverlay((current) => linkGoal(current, goalId, box.id));
            }}
          >
            <option value="" disabled>
              Link to a goal
            </option>
            {free.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        )}
        <Button icon={Plus} onClick={() => editGoal(null)}>
          Add goal
        </Button>
      </div>
    </div>
  );
}
