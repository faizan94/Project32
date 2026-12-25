import { ChevronDown, FolderOpen, GitBranch } from 'lucide-react';
import { useState } from 'react';
import { errorText } from '../../api/client.ts';
import { useProject } from '../../api/queries.ts';
import { Button } from '../../design/Button.tsx';
import { Field, Input } from '../../design/Field.tsx';
import { dateTime } from '../../design/format.ts';
import { Popover } from '../../design/Popover.tsx';
import { Failed, Loading, Notice, Working } from '../../design/States.tsx';
import { shortPath } from './paths.ts';
import {
  openFolder,
  otherFolders,
  pickFolder,
  setMenu,
  stopWaiting,
  useProjectList,
  useProjects,
} from './projects.ts';

/** Folders shown before the person asks for all. */
const SHOWN = 8;

/** The name of the open project. Opens the menu to go to another folder. */
export function ProjectMenu() {
  const { data } = useProject();
  const menuOpen = useProjects((state) => state.menuOpen);
  return (
    <Popover
      open={menuOpen}
      onOpenChange={setMenu}
      trigger={({ open, toggle }) => (
        <Button
          variant="ghost"
          className="max-w-full"
          aria-expanded={open}
          title={data ? `${data.root}\nOpen another folder` : 'Open a folder'}
          onClick={toggle}
        >
          <span className="max-w-48 truncate text-sm font-semibold text-ink">
            {data?.name ?? 'Open a folder'}
          </span>
          {data?.branch && !data.plainFolder && (
            <span className="hidden min-w-0 items-center gap-1 text-xs font-normal text-faint xl:flex">
              <GitBranch size={12} className="shrink-0" aria-hidden />
              <span className="max-w-40 truncate">{data.branch}</span>
              {data.dirty && (
                <span title="Files on disk differ from the last commit">(edited)</span>
              )}
            </span>
          )}
          <ChevronDown size={13} className="shrink-0" aria-hidden />
        </Button>
      )}
    >
      {() => <Folders />}
    </Popover>
  );
}

function Folders() {
  const { data, error: listError, refetch } = useProjectList();
  const { step, error } = useProjects();
  const [path, setPath] = useState('');
  const [isLong, setIsLong] = useState(false);
  const busy = step !== 'idle';
  const others = data ? otherFolders(data) : [];
  const shown = isLong ? others : others.slice(0, SHOWN);
  return (
    <div className="space-y-3 p-1.5">
      {data && (
        <p className="text-xs text-faint [overflow-wrap:anywhere]">
          <span className="block font-medium text-soft">Open now</span>
          {data.current}
        </p>
      )}
      {step === 'picking' && (
        <Working label="Choose a folder in the window that just opened" onCancel={stopWaiting} />
      )}
      {step === 'opening' && <Loading label="Opening the folder" />}
      {!busy && (
        <Button
          icon={FolderOpen}
          variant="primary"
          className="w-full"
          onClick={() => void pickFolder()}
        >
          Open folder...
        </Button>
      )}
      {error && <Notice tone="removed">{error}</Notice>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void openFolder(path);
        }}
      >
        <Field label="Or paste its full path">
          <span className="flex gap-1.5">
            <Input
              value={path}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setPath(event.target.value)}
            />
            <Button type="submit" disabled={busy || path.trim() === ''}>
              Open
            </Button>
          </span>
        </Field>
      </form>
      {listError && <Failed error={errorText(listError)} onRetry={() => void refetch()} />}
      {others.length > 0 && (
        <section aria-label="Recent folders">
          <h2 className="text-xs font-medium text-soft">Recent</h2>
          <ul className="-mx-1.5">
            {shown.map(({ root, name, openedAt }) => (
              <li key={root}>
                <button
                  type="button"
                  title={root}
                  disabled={busy}
                  onClick={() => void openFolder(root)}
                  className="w-full rounded-control px-1.5 py-1.5 text-left transition-colors hover:bg-hover disabled:opacity-45"
                >
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    <span className="shrink-0 text-xs text-faint">{dateTime(openedAt)}</span>
                  </span>
                  <span className="block truncate text-xs text-faint">{shortPath(root)}</span>
                </button>
              </li>
            ))}
          </ul>
          {others.length > shown.length && (
            <Button variant="ghost" onClick={() => setIsLong(true)}>
              Show all {others.length}
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
