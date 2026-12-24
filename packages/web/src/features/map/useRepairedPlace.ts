import { useEffect } from 'react';
import { placeOnLoad, repairPlace } from '../../state/navigate.ts';
import { correctPlace, usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';

// Once per page load, not once per mount: Back must show what was there.
let isLoaded = false;

/** A link can name a floor that does not hold the open group, or a box that is not in sight. */
export function useRepairedPlace(): void {
  const { index } = useWorkspace();
  const place = usePlace();
  useEffect(() => {
    const patch = (isLoaded ? null : placeOnLoad(index, place)) ?? repairPlace(index, place);
    isLoaded = true;
    if (patch) correctPlace(patch);
  }, [index, place]);
}
