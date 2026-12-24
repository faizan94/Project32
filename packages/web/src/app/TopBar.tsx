import { GitBranch } from 'lucide-react';
import { useProject } from '../api/queries.ts';
import { Slot } from '../plugins/registry.tsx';

export function TopBar() {
  return (
    <header className="z-20 grid h-(--bar-height) shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-edge bg-surface px-3">
      <div className="flex min-w-0 items-center gap-3">
        <ProjectName />
        <Slot name="top-left" props={{}} />
      </div>
      <Slot name="top-center" props={{}} />
      <div className="flex items-center justify-end gap-1.5">
        <Slot name="top-right" props={{}} />
      </div>
    </header>
  );
}

function ProjectName() {
  const { data } = useProject();
  if (!data) return null;
  return (
    <div className="flex min-w-0 items-baseline gap-2" title={data.root}>
      <span className="truncate text-sm font-semibold">{data.name}</span>
      {data.branch && !data.plainFolder && (
        <span className="hidden min-w-0 items-center gap-1 text-xs text-faint xl:flex">
          <GitBranch size={12} className="shrink-0" aria-hidden />
          <span className="truncate">{data.branch}</span>
          {data.dirty && <span title="Files on disk differ from the last commit">(edited)</span>}
        </span>
      )}
    </div>
  );
}
