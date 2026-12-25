import { ArrowLeft } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { openReview, usePlace } from '../../state/place.ts';

/** In the top bar: goes back Home from the map. */
export function HomeButton() {
  const isOnMap = usePlace((place) => place.floor !== null && place.reviewId === null);
  if (!isOnMap) return null;
  return (
    <Button icon={ArrowLeft} variant="ghost" onClick={() => openReview(null)}>
      Home
    </Button>
  );
}
