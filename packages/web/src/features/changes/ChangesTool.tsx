import type { FileChange, ReviewState } from '@p32/core';
import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { LineCounts } from '../../design/Badge.tsx';
import { statusLabel, statusTone, toneText } from '../../design/tone.ts';
import { Slot } from '../../plugins/registry.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import { PatchView } from './PatchView.tsx';

/** Shows what changed: one diff for a file, or a list of files that open in place for a group. */
export function ChangesTool({ target, workspace }: ToolProps) {
  if (target.kind !== 'box' || !workspace.review) return null;
  const { state } = workspace.review;
  const [only] = target.changed;
  if (only && (target.path || target.box.kind === 'file')) {
    return <PatchView change={only} state={state} />;
  }
  return (
    <ul className="divide-y divide-edge">
      {target.changed.map((change) => (
        <FileEntry
          key={change.path}
          change={change}
          state={state}
          startOpen={target.changed.length === 1}
        />
      ))}
    </ul>
  );
}

const statusOf = {
  added: 'added',
  modified: 'changed',
  removed: 'removed',
  renamed: 'moved',
} as const;

function FileEntry({
  change,
  state,
  startOpen,
}: {
  change: FileChange;
  state: ReviewState;
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const status = statusOf[change.status];
  return (
    <li>
      <div className="flex items-center gap-2 pr-3 transition-colors hover:bg-hover">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          title={change.path}
          className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pl-3 text-left"
        >
          <ChevronRight
            size={14}
            className={clsx('shrink-0 text-faint transition-transform', open && 'rotate-90')}
            aria-hidden
          />
          <span className="truncate">{change.path}</span>
          <span className={clsx('shrink-0 text-xs', toneText[statusTone[status]])}>
            {statusLabel[status]}
          </span>
        </button>
        <LineCounts additions={change.additions} deletions={change.deletions} />
        <Slot name="file-actions" props={{ path: change.path }} />
      </div>
      {open && (
        <div className="border-t border-edge bg-canvas">
          <PatchView change={change} state={state} />
        </div>
      )}
    </li>
  );
}
