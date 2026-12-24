import { type FileChange, settleState } from '@p32/core';
import clsx from 'clsx';
import { useMemo } from 'react';
import { LineCounts } from '../../design/Badge.tsx';
import { fileName } from '../../design/format.ts';
import { Empty } from '../../design/States.tsx';
import { usePlace } from '../../state/place.ts';
import { useWorkspace, type Workspace } from '../../state/workspace.ts';
import { revealBox } from '../../state/navigate.ts';
import { type ChangeGroup, groupByTopBox } from './review.ts';
import { SettleIcon } from './SettleIcon.tsx';
import { useOpenFile } from './useOpenFile.ts';

type Current = NonNullable<Workspace['review']>;

/** Every changed file, under the top box it belongs to. Nothing is left out. */
export function ChangedFiles({ current }: { current: Current }) {
  const { index } = useWorkspace();
  const groups = useMemo(
    () => groupByTopBox(current.diff.files, index),
    [current.diff.files, index],
  );
  if (groups.length === 0)
    return <Empty title="Nothing changed">The two versions are the same.</Empty>;
  return (
    <section aria-label="Changed files" className="space-y-3 border-t border-edge px-2 py-3">
      {groups.map((group) => (
        <Group
          key={group.box.id}
          group={group}
          current={current}
          onOpen={() => revealBox(index, group.box.id, { tool: 'changes' })}
        />
      ))}
    </section>
  );
}

function Group({
  group,
  current,
  onOpen,
}: {
  group: ChangeGroup;
  current: Current;
  onOpen: () => void;
}) {
  const openFile = useOpenFile();
  const selection = usePlace((place) => place.selection);
  const { review, progress } = current.state;
  const paths = group.files.map(({ change }) => change.path);
  const isOpen = (path: string, ownerId: string) =>
    selection?.kind === 'box' &&
    (selection.path
      ? selection.path === path
      : selection.id === ownerId && ownerId.startsWith('file:'));
  return (
    <div>
      {group.box.kind !== 'file' && (
        <button
          type="button"
          onClick={onOpen}
          className="flex h-7 w-full items-center gap-2 rounded-control px-2 text-left font-semibold transition-colors hover:bg-hover"
        >
          <SettleIcon state={settleState(paths, review, progress)} />
          <span className="truncate">{group.box.title}</span>
          <span className="font-normal text-faint">{paths.length}</span>
        </button>
      )}
      <ul>
        {group.files.map(({ change, ownerId }) => (
          <li key={change.path}>
            <button
              type="button"
              title={change.path}
              onClick={() => openFile(change.path)}
              className={clsx(
                'flex h-7 w-full items-center gap-2 rounded-control pr-2 pl-4 text-left transition-colors hover:bg-hover',
                isOpen(change.path, ownerId) && 'bg-hover',
              )}
            >
              <SettleIcon state={settleState([change.path], review, progress)} />
              <span className={clsx('min-w-0 flex-1 truncate', textOf[change.status])}>
                {fileName(change.path)}
              </span>
              <LineCounts additions={change.additions} deletions={change.deletions} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const textOf: Record<FileChange['status'], string> = {
  added: 'text-added',
  modified: 'text-changed',
  removed: 'text-removed line-through',
  renamed: 'text-moved',
};
