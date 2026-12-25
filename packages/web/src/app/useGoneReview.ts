import { useEffect } from 'react';
import { ServerError } from '../api/client.ts';
import { keys, queryClient, useProject } from '../api/queries.ts';
import { toast } from '../design/toast.tsx';
import { correctPlace, usePlace } from '../state/place.ts';
import { startPlace } from '../state/url.ts';

/** A link can name a review of another project, or a deleted one. Leads Home and says so. */
export function useGoneReview(hasFailed: boolean): void {
  const reviewId = usePlace((place) => place.reviewId);
  const project = useProject().data?.name;
  useEffect(() => {
    if (!hasFailed || reviewId === null || project === undefined) return;
    // Read once. Watching the query here would ask the server for the review twice.
    const error = queryClient.getQueryState(keys.review(reviewId))?.error;
    if (!(error instanceof ServerError) || error.status !== 404) return;
    toast(`This change is not in ${project}.`, 'removed');
    correctPlace(startPlace);
  }, [hasFailed, reviewId, project]);
}
