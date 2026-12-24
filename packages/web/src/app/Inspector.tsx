import type { Box } from '@p32/core';
import clsx from 'clsx';
import { X } from 'lucide-react';
import { AiMark } from '../design/AiMark.tsx';
import { IconButton } from '../design/Button.tsx';
import { ErrorBoundary } from '../design/ErrorBoundary.tsx';
import { onRovingKey, rovingTab } from '../design/roving.ts';
import { plural } from '../design/format.ts';
import { allTools, Slot } from '../plugins/registry.tsx';
import type { ToolProps } from '../plugins/types.ts';
import { go, usePlace } from '../state/place.ts';
import { useInspectorWidth } from '../state/narrow.ts';
import { isAiText } from '../state/parts.ts';
import type { Workspace } from '../state/workspace.ts';
import { ResizeHandle } from './ResizeHandle.tsx';

export function Inspector(props: ToolProps) {
  const width = useInspectorWidth();
  const wanted = usePlace((place) => place.tool);
  const tools = allTools().filter((tool) => tool.when(props));
  const open = tools.find((tool) => tool.id === wanted) ?? tools[0];
  const { target } = props;
  const targetId = target.kind === 'box' ? target.box.id : target.id;
  return (
    <aside
      aria-label="Inspector"
      style={{ width }}
      className="slide-in absolute inset-y-0 right-0 z-10 flex flex-col border-l border-edge bg-surface shadow-float xl:relative xl:z-auto xl:shadow-none"
    >
      <ResizeHandle />
      <Heading {...props} />
      <div className="flex flex-wrap gap-1.5 px-4 pb-3 empty:hidden">
        <Slot name="inspector-actions" props={props} />
      </div>
      <div
        role="tablist"
        aria-label="Tools"
        onKeyDown={onRovingKey}
        className="flex flex-wrap gap-0.5 border-b border-edge px-2.5 pb-2"
      >
        {tools.map(({ id, title }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === open?.id}
            tabIndex={rovingTab(id === open?.id)}
            onClick={() => go({ tool: id })}
            className={clsx(
              'h-7 rounded-control px-2 font-medium transition-colors',
              id === open?.id ? 'bg-hover text-ink' : 'text-faint hover:bg-hover hover:text-ink',
            )}
          >
            {title}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={open?.title} className="min-h-0 flex-1 overflow-auto">
        {open && (
          <ErrorBoundary key={`${open.id}|${targetId}`}>
            <open.Panel {...props} />
          </ErrorBoundary>
        )}
      </div>
    </aside>
  );
}

function Heading({ target, workspace }: ToolProps) {
  return (
    <div className="flex items-start gap-2 px-4 pt-3 pb-2.5">
      <div className="min-w-0 flex-1">
        {target.kind === 'line' ? (
          <h2 className="text-title font-semibold [overflow-wrap:anywhere]">
            {target.from.title} <span className="text-faint">to</span> {target.to.title}
          </h2>
        ) : (
          <BoxHeading box={target.box} workspace={workspace} />
        )}
      </div>
      <IconButton icon={X} label="Close" onClick={() => go({ selection: null })} />
    </div>
  );
}

function BoxHeading({ box, workspace }: { box: Box; workspace: Workspace }) {
  // Made-up groups such as "Files" and "Other" have no real folder to show.
  const shown = box.path.includes('~') || box.path === box.title ? '' : box.path;
  return (
    <>
      <h2 className="truncate text-title font-semibold" title={box.title}>
        {box.title}
      </h2>
      <p className="truncate text-xs text-faint" title={shown}>
        {[
          shown,
          box.kind !== 'file' && plural(box.fileCount, 'file'),
          plural(box.lineCount, 'line'),
        ]
          .filter(Boolean)
          .join(', ')}
      </p>
      {box.summary && (
        <p className="mt-1 text-soft">
          {isAiText(workspace, box) && <AiMark />}
          {box.summary}
        </p>
      )}
    </>
  );
}
