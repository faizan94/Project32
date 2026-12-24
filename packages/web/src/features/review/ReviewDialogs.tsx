import { usePlace } from '../../state/place.ts';
import { RecordDialog } from './RecordDialog.tsx';
import { StartDialog } from './StartDialog.tsx';
import { useReviewUi } from './ui.ts';

export function ReviewDialogs() {
  const dialog = useReviewUi((state) => state.dialog);
  const reviewId = usePlace((place) => place.reviewId);
  if (dialog === 'start') return <StartDialog />;
  if (dialog === 'record' && reviewId) return <RecordDialog reviewId={reviewId} />;
  return null;
}
