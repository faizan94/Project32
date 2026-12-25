import { Map as MapIcon } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { openMap, usePlace } from '../../state/place.ts';

/** In the top bar. */
export function MapButton() {
  const isOpen = usePlace((place) => place.floor !== null && place.reviewId === null);
  return (
    <Button icon={MapIcon} aria-current={isOpen ? 'page' : undefined} onClick={openMap}>
      Map
    </Button>
  );
}
