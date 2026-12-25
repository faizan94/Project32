import type { RefList } from '@p32/core';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { ago } from '../../design/format.ts';
import { Notice } from '../../design/States.tsx';
import { updateBranches, useBranchUpdate } from './branches.ts';

/** Says how old the list of branches is, and gets a new one when the person asks. */
export function BranchUpdate({ refs }: { refs: RefList }) {
  const { running, problem } = useBranchUpdate();
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-xs text-faint">
          {running
            ? 'Checking for newer work. This can take a minute.'
            : refs.lastFetchedAt
              ? `Last checked for newer work ${ago(refs.lastFetchedAt)}`
              : 'Not checked for newer work yet'}
        </p>
        <Button disabled={running} onClick={() => void updateBranches()}>
          {running ? (
            <LoaderCircle size={14} className="animate-spin" aria-hidden />
          ) : (
            <RefreshCw size={14} aria-hidden />
          )}
          Check for newer work
        </Button>
      </div>
      {problem && <Notice tone="changed">{problem}</Notice>}
    </div>
  );
}
