import type { ReviewSummary } from '@p32/core';
import { ChevronDown, GitPullRequestArrow, Plus, Trash2, X } from 'lucide-react';
import { api, errorText } from '../../api/client.ts';
import { keys, queryClient, useReviews } from '../../api/queries.ts';
import { ask } from '../../design/ask.tsx';
import { Badge } from '../../design/Badge.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { dateTime } from '../../design/format.ts';
import { Popover } from '../../design/Popover.tsx';
import { Failed, Loading } from '../../design/States.tsx';
import { toast } from '../../design/toast.tsx';
import type { Tone } from '../../design/tone.ts';
import { openReview, usePlace } from '../../state/place.ts';
import { reviewScope } from './review.ts';
import { openDialog } from './ui.ts';
import { useRefContext } from './useRefContext.ts';

const stateTone: Record<ReviewSummary['state'], Tone> = {
  open: 'neutral',
  approved: 'added',
  rejected: 'removed',
};

/** Starts, switches and leaves reviews. */
export function ReviewMenu() {
  const reviewId = usePlace((place) => place.reviewId);
  const { data } = useReviews();
  const current = data?.find((review) => review.id === reviewId);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Popover
        trigger={({ open, toggle }) => (
          <Button variant={reviewId ? 'ghost' : 'soft'} aria-expanded={open} onClick={toggle}>
            <GitPullRequestArrow size={14} aria-hidden />
            <span className="max-w-40 truncate">{current?.title ?? 'Review'}</span>
            <ChevronDown size={13} aria-hidden />
          </Button>
        )}
      >
        {(close) => (
          <ReviewList
            onStart={() => {
              close();
              openDialog('start');
            }}
            onOpen={(id) => {
              close();
              openReview(id);
            }}
          />
        )}
      </Popover>
      {reviewId && <IconButton icon={X} label="Leave review" onClick={() => openReview(null)} />}
    </div>
  );
}

function ReviewList({ onStart, onOpen }: { onStart: () => void; onOpen: (id: string) => void }) {
  const { data, error, refetch } = useReviews();
  const reviewId = usePlace((place) => place.reviewId);
  const context = useRefContext();
  const scopeOf = ({ base, head }: ReviewSummary) => reviewScope(base, head, context);
  return (
    <div className="space-y-1">
      <Button icon={Plus} variant="primary" className="w-full" onClick={onStart}>
        Start review
      </Button>
      {error && <Failed error={errorText(error)} onRetry={() => void refetch()} />}
      {!data && !error && <Loading />}
      {data?.length === 0 && <p className="p-3 text-center text-faint">No reviews yet.</p>}
      {data?.map((review) => (
        <div
          key={review.id}
          className="group flex items-center gap-1 rounded-control pr-1 transition-colors hover:bg-hover"
        >
          <button
            type="button"
            aria-current={review.id === reviewId}
            onClick={() => onOpen(review.id)}
            className="min-w-0 flex-1 rounded-control px-2.5 py-1.5 text-left"
          >
            <span className="block truncate">{review.title}</span>
            <span className="block truncate text-xs text-faint">
              {dateTime(review.createdAt)}
              {review.title !== scopeOf(review) && `, ${scopeOf(review)}`}
            </span>
          </button>
          <Badge tone={stateTone[review.state]}>{review.state}</Badge>
          <IconButton
            icon={Trash2}
            label={`Delete ${review.title}`}
            onClick={() => void askDelete(review)}
          />
        </div>
      ))}
    </div>
  );
}

async function askDelete(review: ReviewSummary): Promise<void> {
  const yes = await ask({
    title: `Delete "${review.title}"?`,
    body: 'Its verdicts, its log and its approval record are lost. This cannot be undone.',
    confirm: 'Delete review',
    danger: true,
  });
  if (yes === null) return;
  try {
    await api.deleteReview(review.id);
    if (usePlace.getState().reviewId === review.id) openReview(null);
    void queryClient.invalidateQueries({ queryKey: keys.reviews });
  } catch (error) {
    toast(errorText(error), 'removed');
  }
}
