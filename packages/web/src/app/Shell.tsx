import { useContext } from 'react';
import { Button } from '../design/Button.tsx';
import { Failed, Loading } from '../design/States.tsx';
import { ToastHost } from '../design/toast.tsx';
import { isFilled, Slot } from '../plugins/registry.tsx';
import { useCoveredWidth } from '../state/narrow.ts';
import { usePlace } from '../state/place.ts';
import { useTarget, WorkspaceContext } from '../state/workspace.ts';
import { Inspector } from './Inspector.tsx';
import { TopBar } from './TopBar.tsx';

/** Page layout. It knows the places, not the features that fill them. */
export function Shell() {
  const state = useContext(WorkspaceContext);
  const target = useTarget();
  const covered = useCoveredWidth();
  const inReview = usePlace((place) => place.reviewId !== null);
  // Until a feature fills `change`, a review shows on the map as before.
  const isChange = inReview && isFilled('change');
  return (
    <div className="flex h-full flex-col">
      <TopBar />
      {state.status === 'ready' && state.problem && <Stale {...state.problem} />}
      {state.status === 'ready' && <Slot name="banner" props={{}} />}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {state.status === 'loading' && (
          <div className="flex-1 pt-[20vh]">
            <Loading label="Reading the code" />
          </div>
        )}
        {state.status === 'error' && (
          <div className="mx-auto w-full max-w-md pt-[20vh]">
            <Failed error={state.error} onRetry={state.retry} />
          </div>
        )}
        {state.status === 'ready' && isChange && <Slot name="change" props={{}} />}
        {state.status === 'ready' && !isChange && (
          <>
            <Slot name={inReview ? 'side' : 'home'} props={{}} />
            <main className="relative isolate min-w-0 flex-1 basis-0 xl:min-w-90">
              <Slot name="main" props={{}} />
            </main>
            {target && <Inspector target={target} workspace={state.workspace} />}
          </>
        )}
      </div>
      <Slot name="talk" props={{}} />
      <Slot name="overlay" props={{}} />
      <ToastHost right={covered} />
    </div>
  );
}

/** What is on screen can be old, and a verdict on old code is worth nothing. So say it. */
function Stale({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex shrink-0 items-center gap-3 border-b border-edge bg-removed/10 px-3 py-1 text-removed"
    >
      <p className="min-w-0 flex-1 truncate" title={error}>
        This may be old. Reading it again failed: {error}
      </p>
      <Button variant="ghost" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
