import { useContext } from 'react';
import { Button } from '../design/Button.tsx';
import { Failed, Loading } from '../design/States.tsx';
import { ToastHost } from '../design/toast.tsx';
import { Slot } from '../plugins/registry.tsx';
import { useCoveredWidth } from '../state/narrow.ts';
import { usePlace } from '../state/place.ts';
import { useTarget, WorkspaceContext } from '../state/workspace.ts';
import { Inspector } from './Inspector.tsx';
import { TopBar } from './TopBar.tsx';
import { useGoneReview } from './useGoneReview.ts';

/** Page layout. It knows the places, not the features that fill them. */
export function Shell() {
  const state = useContext(WorkspaceContext);
  const target = useTarget();
  const covered = useCoveredWidth();
  const page = usePlace(({ reviewId, floor }) =>
    reviewId !== null ? 'change' : floor === null ? 'home' : 'map',
  );
  useGoneReview(state.status === 'error');
  return (
    <div className="flex h-full flex-col">
      <TopBar />
      {state.status === 'ready' && state.problem && <Stale {...state.problem} />}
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
        {state.status === 'ready' && page === 'change' && <Slot name="change" props={{}} />}
        {state.status === 'ready' && page === 'home' && (
          <main className="min-w-0 flex-1 overflow-auto">
            <Slot name="home" props={{}} />
          </main>
        )}
        {state.status === 'ready' && page === 'map' && (
          <>
            <main className="relative isolate min-w-0 flex-1 basis-0 xl:min-w-90">
              <Slot name="main" props={{}} />
            </main>
            {target && <Inspector target={target} workspace={state.workspace} />}
          </>
        )}
        <ToastHost right={covered} />
      </div>
      <Slot name="talk" props={{}} />
      <Slot name="overlay" props={{}} />
    </div>
  );
}

/** What is on screen can be old, and a decision on old code is worth nothing. So say it. */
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
