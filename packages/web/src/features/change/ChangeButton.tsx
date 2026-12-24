import { ArrowLeft } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { openReview, usePlace } from '../../state/place.ts';

/** In the top bar: goes back Home from a change. */
export function ChangeButton() {
  const inChange = usePlace((place) => place.reviewId !== null);
  if (!inChange) return null;
  return (
    <Button icon={ArrowLeft} variant="ghost" onClick={() => openReview(null)}>
      Home
    </Button>
  );
}
