import { ArrowLeft, Plus } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { openReview, usePlace } from '../../state/place.ts';
import { openDialog } from './ui.ts';

/** In the top bar: goes back Home from a change, or starts one. */
export function ChangeButton() {
  const inChange = usePlace((place) => place.reviewId !== null);
  if (inChange)
    return (
      <Button icon={ArrowLeft} variant="ghost" onClick={() => openReview(null)}>
        Home
      </Button>
    );
  return (
    <Button icon={Plus} onClick={() => openDialog('start')}>
      Start a change
    </Button>
  );
}
