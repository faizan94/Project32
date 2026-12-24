import { Segmented } from '../../design/Segmented.tsx';
import { placeForFloor } from '../../state/navigate.ts';
import { go, usePlace } from '../../state/place.ts';
import { useWorkspaceOrNull } from '../../state/workspace.ts';
import { floors } from './floors.ts';

export function FloorSwitch() {
  const workspace = useWorkspaceOrNull();
  const floor = usePlace((place) => place.floor);
  return (
    <Segmented
      label="Floor"
      value={floor}
      options={floors}
      onChange={(next) =>
        workspace && go(placeForFloor(workspace.index, next, usePlace.getState()))
      }
    />
  );
}
