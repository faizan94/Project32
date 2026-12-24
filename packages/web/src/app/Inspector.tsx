import clsx from 'clsx';
import { X } from 'lucide-react';
import { Badge } from '../design/Badge.tsx';
import { IconButton } from '../design/Button.tsx';
import { ErrorBoundary } from '../design/ErrorBoundary.tsx';
import { plural } from '../design/format.ts';
import { statusLabel, statusTone } from '../design/tone.ts';
import { allTools, Slot } from '../plugins/registry.tsx';
import type { ToolProps } from '../plugins/types.ts';
import { go, usePlace } from '../state/place.ts';
import { useInspectorWidth } from '../state/narrow.ts';
import type { Target, Workspace } from '../state/workspace.ts';
import { ResizeHandle } from './ResizeHandle.tsx';

type BoxTarget = Extract<Target, { kind: 'box' }>;

export function Inspector(props: ToolProps) {
  const width = useInspectorWidth();
  const wanted = usePlace((place) => place.tool);
  const tools = allTools().filter((tool) => tool.when(props));
  const open = tools.find((tool) => tool.id === wanted) ?? tools[0];
  const { target } = props;
  const targetKey = target.kind === 'box' ? `${target.box.id}|${target.path ?? ''}` : target.id;
  return (
    <aside
      aria-label="Inspector"
      style={{ width }}
      className="slide-in absolute inset-y-0 right-0 z-10 flex flex-col border-l border-edge bg-surface shadow-float xl:relative xl:z-auto xl:shadow-none"
    >
      <ResizeHandle />
      <Heading {...props} />
      <div
        role="tablist"
        aria-label="Tools"
        className="flex gap-0.5 border-b border-edge px-3 pb-2"
      >
        {tools.map(({ id, title, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === open?.id}
            aria-label={title}
            title={title}
            onClick={() => go({ tool: id })}
            className={clsx(
              'flex h-7 items-center gap-1.5 rounded-control px-2.5 font-medium transition-colors',
              id === open?.id ? 'bg-hover text-ink' : 'text-faint hover:bg-hover hover:text-ink',
            )}
          >
            <Icon size={14} aria-hidden />
            {id === open?.id && title}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={open?.title} className="min-h-0 flex-1 overflow-auto">
        {open && (
          <ErrorBoundary key={`${open.id}|${targetKey}`}>
            <open.Panel {...props} />
          </ErrorBoundary>
        )}
      </div>
      <Slot name="inspector-footer" props={props} />
    </aside>
  );
}

function Heading({ target, workspace }: ToolProps) {
  return (
    <div className="flex items-start gap-2 px-4 pt-3 pb-2.5">
      <div className="min-w-0 flex-1">
        {target.kind === 'line' ? (
          <h2 className="text-[15px] font-semibold [overflow-wrap:anywhere]">
            {target.from.title} <span className="text-faint">to</span> {target.to.title}
          </h2>
        ) : (
          <BoxHeading target={target} workspace={workspace} />
        )}
      </div>
      <IconButton icon={X} label="Close" onClick={() => go({ selection: null })} />
    </div>
  );
}

function BoxHeading({ target, workspace }: { target: BoxTarget; workspace: Workspace }) {
  const { box, path, changed } = target;
  const status = path ? undefined : workspace.review?.diff.boxes[box.id]?.status;
  // Made-up groups such as "Files" and "Other" have no real folder to show.
  const shown = path ?? (box.path.includes('~') ? '' : box.path);
  return (
    <>
      <div className="flex items-center gap-2">
        <h2 className="truncate text-[15px] font-semibold" title={box.title}>
          {path ? path.slice(path.lastIndexOf('/') + 1) : box.title}
        </h2>
        {status && <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>}
      </div>
      <p className="truncate text-xs text-faint" title={shown}>
        {[
          shown !== box.title && shown,
          box.kind === 'group' && !path && plural(box.fileCount, 'file'),
          box.kind !== 'goal' && !path && plural(box.lineCount, 'line'),
          changed.length > 0 && box.kind === 'group' && !path && `${changed.length} changed`,
        ]
          .filter(Boolean)
          .join(', ')}
      </p>
      {box.summary && !path && <p className="mt-1 text-soft">{box.summary}</p>}
    </>
  );
}
