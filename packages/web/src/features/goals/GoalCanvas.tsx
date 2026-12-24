import { Plus } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { Empty } from '../../design/States.tsx';
import { usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { editGoal } from './GoalDialog.tsx';

/** What the business floor shows on top of the map: a start when it is empty, else a button. */
export function GoalCanvas() {
  const { overlay } = useWorkspace();
  const floor = usePlace((place) => place.floor);
  if (floor !== 'business') return null;
  const add = (
    <Button
      icon={Plus}
      variant={overlay.goals.length === 0 ? 'primary' : 'soft'}
      onClick={() => editGoal(null)}
    >
      Add goal
    </Button>
  );
  if (overlay.goals.length > 0)
    return (
      <div data-over-map className="absolute top-3 left-3 z-10">
        {add}
      </div>
    );
  return (
    <div className="absolute inset-x-0 top-[20vh] z-10">
      <Empty title="What is this project for?">
        <p>
          This floor holds the goals behind the code. Add a goal, then link the boxes that carry it
          out.
        </p>
        <div className="pt-2">{add}</div>
      </Empty>
    </div>
  );
}
