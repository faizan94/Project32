import type { NodeProps } from '@xyflow/react';
import { ChevronRight, Folder } from 'lucide-react';
import { memo } from 'react';
import { plural } from '../../design/format.ts';
import { enterGroup } from '../../state/navigate.ts';
import { useWorkspace } from '../../state/workspace.ts';
import type { FrameNode } from './flow.ts';
import { isBoxKey } from './keys.ts';

/** A folder on the code floor, drawn around its files. */
export const FrameNodeView = memo(function FrameNodeView({ data }: NodeProps<FrameNode>) {
  const { index } = useWorkspace();
  const { id, title, canOpen, shown, total, hiddenChanges } = data.section;
  const name = (
    <>
      <span className="flex items-center gap-2">
        <Folder size={14} className="shrink-0 text-faint" aria-hidden />
        <span className="truncate text-sm font-semibold">{title}</span>
        {canOpen && <ChevronRight size={14} className="shrink-0 text-faint" aria-hidden />}
      </span>
      <span className="block truncate pl-5.5 text-xs text-faint">
        {shown === total ? plural(total, 'file') : `${shown} of ${plural(total, 'file')}`}
        {hiddenChanges > 0 && (
          <span className="text-changed">, {hiddenChanges} more changed inside</span>
        )}
      </span>
    </>
  );
  const look = 'absolute top-1.5 left-1.5 max-w-[calc(100%-0.75rem)] px-2 py-1 text-left';
  return (
    <div className="appear h-full w-full rounded-panel border border-edge bg-surface/60">
      {canOpen ? (
        <button
          type="button"
          title={`Show only ${title}`}
          onClick={(event) => {
            event.stopPropagation();
            enterGroup(index, id);
          }}
          onKeyDown={(event) => isBoxKey(event.key) && event.stopPropagation()}
          className={`${look} pointer-events-auto rounded-control transition-colors hover:bg-hover`}
        >
          {name}
        </button>
      ) : (
        <div className={`${look} pointer-events-auto`} title={title}>
          {name}
        </div>
      )}
    </div>
  );
});
