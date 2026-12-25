import { ancestors } from '@p32/core';
import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { enterGroup } from '../../state/navigate.ts';
import { go, usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';

/** The way from the parts to the open group. */
export function Breadcrumbs() {
  const { index } = useWorkspace();
  const id = usePlace((place) => place.viewId);
  const floor = usePlace((place) => place.floor);
  const here = index.byId.get(id);
  if (!here || floor === 'business') return null;
  return (
    <nav
      aria-label="Breadcrumbs"
      data-over-map
      className="appear flex min-w-0 items-center gap-1 rounded-control border border-edge bg-surface px-1.5 py-1 shadow-box"
    >
      <button
        type="button"
        onClick={() => go({ floor: 'business', selection: null })}
        className="shrink-0 rounded-small px-1.5 py-0.5 text-soft transition-colors hover:bg-hover hover:text-ink"
      >
        Parts
      </button>
      <ChevronRight size={13} className="shrink-0 text-faint" aria-hidden />
      {ancestors(index, id).map((box) => (
        <Fragment key={box.id}>
          <button
            type="button"
            onClick={() => enterGroup(index, box.id)}
            className="max-w-48 min-w-6 truncate rounded-small px-1.5 py-0.5 text-soft transition-colors hover:bg-hover hover:text-ink"
          >
            {box.title}
          </button>
          <ChevronRight size={13} className="shrink-0 text-faint" aria-hidden />
        </Fragment>
      ))}
      <span
        aria-current="page"
        className="max-w-56 shrink-0 truncate px-1.5 font-medium"
        title={here.title}
      >
        {here.title}
      </span>
    </nav>
  );
}
