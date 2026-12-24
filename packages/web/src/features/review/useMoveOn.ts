import type { Review, ReviewState, VerdictRequest } from '@p32/core';
import { fileName } from '../../design/format.ts';
import { toast } from '../../design/toast.tsx';
import { go, usePlace } from '../../state/place.ts';
import { useSettings } from '../../state/settings.ts';
import { useTarget, useWorkspaceOrNull } from '../../state/workspace.ts';
import { undoRequests, whereNext } from './moveOn.ts';
import { openFile } from './useOpenFile.ts';

interface Given {
  request: Pick<VerdictRequest, 'paths' | 'verdict'>;
  before: Review;
  /** Sends the steps that take the verdict back. */
  undo: (requests: VerdictRequest[]) => void;
}

/** Call it when a verdict is sent. Gives what to do when the server took it. */
export function useMoveOn(): (given: Given) => (next: ReviewState) => void {
  const workspace = useWorkspaceOrNull();
  const target = useTarget();
  return ({ request: { paths, verdict }, before, undo }) => {
    const place = usePlace.getState();
    return (next) => {
      if (verdict === null || !workspace?.review || !useSettings.getState().moveOn) return;
      // The person already went somewhere else.
      if (usePlace.getState().selection !== place.selection) return;
      const onScreen = target?.kind === 'box' ? target.changed.map((file) => file.path) : [];
      const all = workspace.review.diff.files.map((file) => file.path);
      const path = whereNext(paths, onScreen, all, next.progress.open);
      if (path === null) return;
      openFile(workspace.index, path);
      const what = paths.length === 1 ? fileName(paths[0] ?? '') : `${paths.length} files`;
      toast(`${verdict === 'ok' ? 'OK' : 'Concern saved'} for ${what}.`, 'neutral', {
        label: 'Undo',
        run: () => {
          undo(undoRequests(paths, before, next));
          go(place);
        },
      });
    };
  };
}
