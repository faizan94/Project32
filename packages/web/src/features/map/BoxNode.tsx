import { Handle, type NodeProps, Position } from '@xyflow/react';
import clsx from 'clsx';
import { FileCode2, Folder, Target } from 'lucide-react';
import { memo } from 'react';
import { LineCounts } from '../../design/Badge.tsx';
import { plural } from '../../design/format.ts';
import { statusLabel, statusTone, toneText } from '../../design/tone.ts';
import type { BoxNode } from './flow.ts';

const icons = { goal: Target, group: Folder, file: FileCode2 };

const frame = {
  added: 'border-added/60 bg-[color-mix(in_oklab,var(--added)_10%,var(--raised))]',
  changed: 'border-changed/55 bg-[color-mix(in_oklab,var(--changed)_9%,var(--raised))]',
  removed:
    'border-dashed border-removed/60 bg-[color-mix(in_oklab,var(--removed)_9%,var(--raised))]',
  moved: 'border-moved/60 bg-[color-mix(in_oklab,var(--moved)_10%,var(--raised))]',
  unchanged: 'border-edge bg-raised hover:border-edge-strong',
};

export const BoxNodeView = memo(function BoxNodeView({ data, selected }: NodeProps<BoxNode>) {
  const { box, change, marks, dim } = data;
  const status = change?.status ?? 'unchanged';
  const Icon = icons[box.kind];
  return (
    <div
      className={clsx(
        'box appear flex h-full w-full flex-col justify-center gap-1 rounded-panel border px-3.5 text-left',
        frame[status],
        box.kind === 'group' ? 'box-stack' : 'shadow-box',
        selected && 'outline-2 outline-offset-2 outline-accent',
        dim && 'opacity-35',
      )}
    >
      <div className="flex items-center gap-2">
        <Icon
          size={15}
          className={clsx('shrink-0', change ? toneText[statusTone[status]] : 'text-faint')}
          aria-hidden
        />
        <span
          className={clsx(
            'min-w-0 flex-1 text-sm leading-5 font-semibold',
            box.kind === 'goal' ? 'line-clamp-2' : 'truncate',
          )}
          title={box.title}
        >
          {box.title}
        </span>
        {marks.map(({ id, icon: MarkIcon, label, tone }) => (
          <span key={id} role="img" aria-label={label} title={label} className={toneText[tone]}>
            <MarkIcon size={15} aria-hidden />
          </span>
        ))}
      </div>
      {box.summary && (
        <p className="line-clamp-2 text-xs leading-[18px] text-soft" title={box.summary}>
          {box.summary}
        </p>
      )}
      <div className="flex items-center justify-between gap-2 text-xs text-faint">
        <span className="truncate">
          {change && status !== 'changed' && (
            <span className={toneText[statusTone[status]]}>{statusLabel[status]} </span>
          )}
          {box.kind === 'goal' && 'Goal'}
          {box.kind === 'group' && `${plural(box.fileCount, 'file')}, `}
          {box.kind !== 'goal' && plural(box.lineCount, 'line')}
        </span>
        {change && <LineCounts additions={change.additions} deletions={change.deletions} />}
      </div>
      <Handle type="source" position={Position.Right} title="Drag to another box to connect them" />
      <Handle type="target" position={Position.Left} isConnectableStart={false} />
    </div>
  );
});
