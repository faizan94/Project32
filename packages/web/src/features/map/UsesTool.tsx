import { useState } from 'react';
import { Button } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import type { ToolProps } from '../../plugins/types.ts';
import { isMadeUp } from '../../state/folders.ts';
import { revealBox } from '../../state/navigate.ts';
import { go } from '../../state/place.ts';
import type { Workspace } from '../../state/workspace.ts';
import { type Connection, connectionsOf } from './connections.ts';
import { hasGaps, isUnread } from './gaps.ts';

const SHOWN = 8;
export const USES_TOOL = 'uses';

/** What the selected box uses and what uses it, also outside the open folder. */
export function UsesTool({ target, workspace }: ToolProps) {
  if (target.kind !== 'box') return null;
  const { uses, usedBy } = connectionsOf(workspace, target.box.id);
  const none = (text: string): string => {
    if (isUnread(workspace, target.box)) return 'Not known, because it was not read.';
    return hasGaps(workspace.map) ? `${text}, as far as the map knows.` : `${text}.`;
  };
  return (
    <div className="space-y-5 p-4">
      <List
        title="Uses"
        none={none('It uses nothing else in this project')}
        list={uses}
        {...workspace}
      />
      <List
        title="Used by"
        none={none('Nothing else in this project uses it')}
        list={usedBy}
        {...workspace}
      />
    </div>
  );
}

interface ListProps extends Pick<Workspace, 'index'> {
  title: string;
  none: string;
  list: Connection[];
}

function List({ title, none, list, index }: ListProps) {
  const [isLong, setIsLong] = useState(false);
  const shown = isLong ? list : list.slice(0, SHOWN);
  return (
    <section>
      <h3 className="mb-1 font-semibold">
        {title} {list.length > 0 && <span className="font-normal text-faint">{list.length}</span>}
      </h3>
      {list.length === 0 && <p className="text-faint">{none}</p>}
      <ul>
        {shown.map(({ box, count }) => (
          <li key={box.id}>
            <button
              type="button"
              title={box.path}
              onClick={() => revealBox(index, box.id, { tool: USES_TOOL })}
              className="flex w-full items-baseline gap-2 rounded-small px-2 py-1 text-left transition-colors hover:bg-hover"
            >
              <span className="truncate font-medium">{box.title}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-faint">
                {isMadeUp(box) ? '' : box.path}
              </span>
              {count > 1 && (
                <span className="shrink-0 text-xs text-faint">{plural(count, 'connection')}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <Button variant="ghost" onClick={() => setIsLong(true)}>
          Show all {list.length}
        </Button>
      )}
    </section>
  );
}

/** The numbers in one line, so they are seen without opening the tab. */
export function UsesLine({ target, workspace }: ToolProps) {
  if (target.kind !== 'box') return null;
  const { uses, usedBy } = connectionsOf(workspace, target.box.id);
  if (uses.length + usedBy.length === 0 || isUnread(workspace, target.box)) return null;
  return (
    <button
      type="button"
      title="Show what it uses and what uses it"
      onClick={() => go({ tool: USES_TOOL })}
      className="w-full rounded-small text-left text-soft transition-colors hover:text-ink"
    >
      Uses {uses.length}, used by {usedBy.length}
    </button>
  );
}
