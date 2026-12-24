import { useContext } from 'react';
import { Failed, Loading } from '../design/States.tsx';
import { ToastHost } from '../design/toast.tsx';
import { Slot } from '../plugins/registry.tsx';
import { useCoveredWidth } from '../state/narrow.ts';
import { useTarget, WorkspaceContext } from '../state/workspace.ts';
import { Inspector } from './Inspector.tsx';
import { TopBar } from './TopBar.tsx';

/** Page layout. It knows the places, not the features that fill them. */
export function Shell() {
  const state = useContext(WorkspaceContext);
  const target = useTarget();
  const covered = useCoveredWidth();
  return (
    <div className="flex h-full flex-col">
      <TopBar />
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
        {state.status === 'ready' && (
          <>
            <Slot name="side" props={{}} />
            <main className="relative isolate min-w-0 flex-1 basis-0 xl:min-w-90">
              <Slot name="main" props={{}} />
            </main>
            {target && <Inspector target={target} workspace={state.workspace} />}
          </>
        )}
      </div>
      <Slot name="overlay" props={{}} />
      <ToastHost right={covered} />
    </div>
  );
}
