import type { FileChange } from '@p32/core';
import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { LineCounts } from '../../design/Badge.tsx';
import { statusLabel, statusTone, toneText } from '../../design/tone.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { PatchView } from './PatchView.tsx';

const statusOf = {
  added: 'added',
  modified: 'changed',
  removed: 'removed',
  renamed: 'moved',
} as const;

/** The changed lines of some files of the open change. One file is open at a time. */
export function CodePanel({ paths }: { paths: string[] }) {
  const { review } = useWorkspace();
  const [chosen, setChosen] = useState<string | null>();
  if (!review) return null;
  const files = review.diff.files.filter((file) => paths.includes(file.path));
  // The first file is open until the person picks one. null: they closed it.
  const open = chosen === undefined ? files[0]?.path : chosen;
  return (
    <ul className="divide-y divide-edge overflow-hidden rounded-control border border-edge">
      {files.map((file) => (
        <li key={file.path}>
          <FileRow
            file={file}
            open={file.path === open}
            onToggle={() => setChosen(file.path === open ? null : file.path)}
          />
          {file.path === open && (
            <div className="border-t border-edge bg-canvas">
              <PatchView path={file.path} state={review.state} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

interface FileRowProps {
  file: FileChange;
  open: boolean;
  onToggle: () => void;
}

function FileRow({ file, open, onToggle }: FileRowProps) {
  const status = statusOf[file.status];
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      title={file.path}
      className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-hover"
    >
      <ChevronRight
        size={14}
        className={clsx('shrink-0 text-faint transition-transform', open && 'rotate-90')}
        aria-hidden
      />
      <span className="min-w-0 truncate">{file.path}</span>
      <span className={clsx('flex-1 text-xs', toneText[statusTone[status]])}>
        {statusLabel[status]}
      </span>
      <LineCounts additions={file.additions} deletions={file.deletions} />
    </button>
  );
}
