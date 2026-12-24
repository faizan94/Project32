import { Handle, type NodeProps, Position } from '@xyflow/react';
import clsx from 'clsx';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  CircleX,
  FileCode2,
  Folder,
  Shapes,
} from 'lucide-react';
import { memo } from 'react';
import { AiMark } from '../../design/AiMark.tsx';
import { LineCounts } from '../../design/Badge.tsx';
import { plural } from '../../design/format.ts';
import { statusLabel, statusTone, toneFill, toneText } from '../../design/tone.ts';
import type { Mark } from '../../plugins/types.ts';
import { enterGroup, placeOfPart } from '../../state/navigate.ts';
import { go } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import type { Outside } from './connections.ts';
import type { BoxNode } from './flow.ts';
import { isBoxKey } from './keys.ts';

const icons = { goal: Shapes, part: Shapes, group: Folder, file: FileCode2 };

const frame = {
  added: 'border-added/60 bg-[color-mix(in_oklab,var(--added)_10%,var(--raised))]',
  changed: 'border-changed/55 bg-[color-mix(in_oklab,var(--changed)_9%,var(--raised))]',
  removed:
    'border-dashed border-removed/60 bg-[color-mix(in_oklab,var(--removed)_9%,var(--raised))]',
  moved: 'border-moved/60 bg-[color-mix(in_oklab,var(--moved)_10%,var(--raised))]',
  unchanged: 'border-edge bg-raised hover:border-edge-strong',
};

const FAILED: Mark = { id: 'failed', label: 'Failed', icon: CircleX, tone: 'removed' };

export const BoxNodeView = memo(function BoxNodeView({ data, selected }: NodeProps<BoxNode>) {
  const { box, change, dim, lit, failed, isAiText, folder, outside, note } = data;
  const status = change?.status ?? 'unchanged';
  const Icon = icons[box.kind];
  const marks = failed ? [FAILED, ...data.marks] : data.marks;
  const isPart = box.kind === 'part';
  return (
    <div
      className={clsx(
        'box appear flex h-full w-full rounded-panel border text-left shadow-box',
        frame[status],
        selected && 'outline-2 outline-offset-2 outline-accent',
        dim && 'opacity-35',
        lit &&
          (failed
            ? 'border-solid border-removed! ring-1 ring-removed'
            : 'border-solid border-accent! ring-1 ring-accent'),
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-3">
        <div className="flex items-center gap-2.5">
          <span
            className={clsx(
              'grid size-8 shrink-0 place-items-center rounded-control',
              toneFill[statusTone[status]],
            )}
          >
            <Icon size={16} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className="min-w-0 flex-1 truncate text-sm leading-5 font-semibold"
                title={box.title}
              >
                {box.title}
              </span>
              {!isPart &&
                marks.map(({ id, icon: MarkIcon, label, tone }) => (
                  <span
                    key={id}
                    role="img"
                    aria-label={label}
                    title={label}
                    className={toneText[tone]}
                  >
                    <MarkIcon size={15} aria-hidden />
                  </span>
                ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5 text-faint">
              <span className="truncate" title={folder || undefined}>
                {change && status !== 'changed' && (
                  <span className={toneText[statusTone[status]]}>{statusLabel[status]} </span>
                )}
                {box.kind !== 'file' && plural(box.fileCount, 'file')}
                {box.kind === 'file' && plural(box.lineCount, 'line')}
                {folder && `, ${folder}`}
              </span>
              {change && <LineCounts additions={change.additions} deletions={change.deletions} />}
            </div>
          </div>
        </div>
        {box.summary && (
          <p className="line-clamp-2 text-xs leading-normal text-soft" title={box.summary}>
            {isAiText && <AiMark />}
            {box.summary}
          </p>
        )}
        {note && (
          <p className="line-clamp-2 text-xs leading-normal text-faint" title={note}>
            {note}
          </p>
        )}
        {isPart && marks.length > 0 && <Words marks={marks} />}
      </div>
      {box.kind !== 'file' && <LookInside id={box.id} title={box.title} isPart={isPart} />}
      {outside && <OutsideCount {...outside} />}
      <Handle type="source" position={Position.Right} />
      <Handle type="target" position={Position.Left} />
    </div>
  );
});

/** On a part a mark has its word next to it. They hang over the edge, so the box keeps its size. */
function Words({ marks }: { marks: Mark[] }) {
  return (
    <span className="absolute -top-2.5 right-3 flex gap-1.5">
      {marks.map(({ id, icon: Icon, label, tone }) => (
        <span
          key={id}
          className={clsx(
            'flex items-center gap-1 rounded-full border border-edge bg-surface px-1.5 text-tiny font-medium',
            toneText[tone],
          )}
        >
          <Icon size={11} aria-hidden />
          {label}
        </span>
      ))}
    </span>
  );
}

/** Lines that leave the map have no box to go to, so the box says how many files are there. */
function OutsideCount({ uses, usedBy }: Outside) {
  const text = [
    uses > 0 && `Uses ${plural(uses, 'file')} outside this map.`,
    usedBy > 0 && `${plural(usedBy, 'file')} outside this map ${usedBy === 1 ? 'uses' : 'use'} it.`,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className="absolute right-3 -bottom-2.5 flex items-center gap-1.5 rounded-full border border-edge bg-surface px-1.5 text-tiny text-faint"
    >
      {uses > 0 && (
        <span className="flex items-center gap-0.5">
          <ArrowUpRight size={11} aria-hidden />
          {uses}
        </span>
      )}
      {usedBy > 0 && (
        <span className="flex items-center gap-0.5">
          <ArrowDownLeft size={11} aria-hidden />
          {usedBy}
        </span>
      )}
    </span>
  );
}

/** Says there is more inside, and goes there with one click. */
function LookInside({ id, title, isPart }: { id: string; title: string; isPart: boolean }) {
  const { index, parts } = useWorkspace();
  return (
    <button
      type="button"
      aria-label={`Look inside ${title}`}
      title="Look inside"
      onClick={(event) => {
        event.stopPropagation();
        if (isPart)
          go(
            placeOfPart(
              index,
              id,
              parts.find((part) => part.id === id),
            ),
          );
        else enterGroup(index, id);
      }}
      onKeyDown={(event) => isBoxKey(event.key) && event.stopPropagation()}
      className="nodrag grid w-8 shrink-0 place-items-center rounded-r-[inherit] border-l border-inherit text-faint transition-colors hover:bg-hover hover:text-ink"
    >
      <ChevronRight size={16} aria-hidden />
    </button>
  );
}
