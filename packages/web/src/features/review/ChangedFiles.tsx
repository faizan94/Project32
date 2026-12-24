import { type FileChange, type SettleState, settleState } from '@p32/core';
import clsx from 'clsx';
import { ArrowDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { LineCounts } from '../../design/Badge.tsx';
import { Button } from '../../design/Button.tsx';
import { Input } from '../../design/Field.tsx';
import { Empty } from '../../design/States.tsx';
import { useSettings } from '../../state/settings.ts';
import { type CurrentReview, useTarget } from '../../state/workspace.ts';
import { nextPath, openPathOf, shortNames } from './review.ts';
import { SettleIcon } from './SettleIcon.tsx';
import { useOpenFile } from './useOpenFile.ts';

/** A list this long needs no filter. */
const FEW = 10;

/** Every changed file, numbered in the order to read them. Nothing is left out. */
export function ChangedFiles({ current }: { current: CurrentReview }) {
  const openFile = useOpenFile();
  const openPath = openPathOf(useTarget());
  const moveOn = useSettings((settings) => settings.moveOn);
  const [filter, setFilter] = useState('');
  const { files } = current.diff;
  const { review, progress } = current.state;
  if (files.length === 0)
    return <Empty title="Nothing changed">The two versions are the same.</Empty>;
  const paths = files.map((file) => file.path);
  const names = shortNames(paths);
  const wanted = filter.trim().toLowerCase();
  return (
    <section aria-label="Changed files" className="border-t border-edge px-2 py-3">
      <header className="flex items-start gap-2 px-2 pb-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Reading order</h3>
          <p className="text-xs text-faint">What others build on comes first.</p>
        </div>
        {/* With a file open, the button is next to OK. */}
        {!openPath && (
          <Button
            icon={ArrowDown}
            onClick={() => openFile(nextPath(paths, openPath, progress.open))}
          >
            Next file
          </Button>
        )}
      </header>
      {!review.approval && (
        <label className="flex items-center gap-2 px-2 pb-2 text-xs text-soft">
          <input
            type="checkbox"
            checked={moveOn}
            onChange={(event) => useSettings.setState({ moveOn: event.target.checked })}
            className="accent-(--accent)"
          />
          Go to the next file after OK or Concern
        </label>
      )}
      {files.length > FEW && (
        <div className="px-2 pb-2">
          <Input
            aria-label="Filter the changed files"
            placeholder="Filter by name or folder"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </div>
      )}
      <ol>
        {files.map(
          (change, i) =>
            change.path.toLowerCase().includes(wanted) && (
              <Row
                key={change.path}
                change={change}
                place={i + 1}
                name={names.get(change.path) ?? change.path}
                state={settleState([change.path], review, progress)}
                isOpen={change.path === openPath}
                onOpen={() => openFile(change.path)}
              />
            ),
        )}
      </ol>
    </section>
  );
}

interface RowProps {
  change: FileChange;
  place: number;
  name: string;
  state: SettleState;
  isOpen: boolean;
  onOpen: () => void;
}

function Row({ change, place, name, state, isOpen, onOpen }: RowProps) {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isOpen) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isOpen]);
  return (
    <li>
      <button
        ref={row}
        type="button"
        title={change.path}
        aria-current={isOpen || undefined}
        onClick={onOpen}
        className={clsx(
          'flex h-7 w-full items-center gap-2 rounded-control px-2 text-left transition-colors hover:bg-hover',
          isOpen && 'bg-hover',
        )}
      >
        <span className="w-5 shrink-0 text-right text-xs text-faint tabular-nums">{place}</span>
        <SettleIcon state={state} />
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className={clsx('max-w-full shrink-0 truncate', textOf[change.status])}>
            {name}
          </span>
          <span className="min-w-0 truncate text-tiny text-faint">
            {change.path.slice(0, -name.length - 1)}
          </span>
        </span>
        <LineCounts additions={change.additions} deletions={change.deletions} />
      </button>
    </li>
  );
}

const textOf: Record<FileChange['status'], string> = {
  added: 'text-added',
  modified: 'text-changed',
  removed: 'text-removed line-through',
  renamed: 'text-moved',
};
