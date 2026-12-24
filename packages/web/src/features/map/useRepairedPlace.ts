import { useEffect } from 'react';
import { repairPlace } from '../../state/navigate.ts';
import { correctPlace, usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';

/** A link can name a floor that does not hold the open group. Shows the floor that does. */
export function useRepairedPlace(): void {
  const { index } = useWorkspace();
  const place = usePlace();
  useEffect(() => {
    const patch = repairPlace(index, place);
    if (patch) correctPlace(patch);
  }, [index, place]);
}
