import { ancestors, ROOT_ID } from '@p32/core';
import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { enterGroup } from '../../state/navigate.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { useView } from './useView.ts';

/** The way from the top of the map to the open group. */
export function Breadcrumbs() {
  const { index } = useWorkspace();
  const { id } = useView();
  const here = index.byId.get(id);
  if (!here || id === ROOT_ID) return null;
  return (
    <nav
      aria-label="Breadcrumbs"
      className="appear absolute top-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-control border border-edge bg-surface px-1.5 py-1 shadow-box"
    >
      {ancestors(index, id).map((box) => (
        <Fragment key={box.id}>
          <button
            type="button"
            onClick={() => enterGroup(index, box.id)}
            className="max-w-48 truncate rounded px-1.5 py-0.5 text-soft transition-colors hover:bg-hover hover:text-ink"
          >
            {box.title}
          </button>
          <ChevronRight size={13} className="shrink-0 text-faint" aria-hidden />
        </Fragment>
      ))}
      <span aria-current="page" className="truncate px-1.5 font-medium">
        {here.title}
      </span>
    </nav>
  );
}
