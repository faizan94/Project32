import { Command } from 'cmdk';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from '../../design/Dialog.tsx';
import { useAllActions } from '../../plugins/registry.tsx';
import type { Action } from '../../plugins/types.ts';
import { searchActions } from './search.ts';
import { setPalette, usePalette } from './store.ts';

/** More rows than this make typing slow. */
const SHOWN = 60;

/** Every action in the app, by typing. Opens with Ctrl K or Cmd K. */
export function Palette() {
  const open = usePalette((state) => state.open);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setPalette(!usePalette.getState().open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return open && <PaletteDialog />;
}

function PaletteDialog() {
  const [text, setText] = useState('');
  const actions = useAllActions();
  const list = useRef<HTMLDivElement>(null);
  // A new search starts at its best answer, also when the list was scrolled.
  useEffect(() => void list.current?.scrollTo(0, 0), [text]);
  const found = searchActions(actions, text);
  const groups = Map.groupBy(found.slice(0, SHOWN), (action) => action.group);
  const run = (action: Action) => {
    setPalette(false);
    action.run();
  };
  return (
    <Dialog bare title="Search" onClose={() => setPalette(false)}>
      <Command shouldFilter={false} loop label="Commands" className="flex max-h-[60vh] flex-col">
        <Command.Input
          data-autofocus
          value={text}
          onValueChange={setText}
          placeholder="Find a change, a part or something to do"
          className="h-12 shrink-0 border-b border-edge bg-transparent px-4 text-title outline-none placeholder:text-faint"
        />
        <Command.List ref={list} className="min-h-0 flex-1 overflow-auto p-1.5">
          <Command.Empty className="p-8 text-center text-faint">
            Nothing fits that text.
          </Command.Empty>
          {[...groups].map(([group, items]) => (
            <Command.Group
              key={group}
              heading={group}
              className="**:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:pt-2.5 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:text-faint"
            >
              {items.map((action) => (
                <Command.Item
                  key={action.id}
                  value={action.id}
                  onSelect={() => run(action)}
                  className="flex h-9 cursor-pointer items-center gap-2.5 rounded-control px-2.5 data-[selected=true]:bg-hover"
                >
                  {action.icon && (
                    <action.icon size={15} className="shrink-0 text-faint" aria-hidden />
                  )}
                  <span className="min-w-0 truncate">{action.title}</span>
                  {action.detail && (
                    <span className="max-w-1/2 shrink-0 truncate text-xs text-faint">
                      {action.detail}
                    </span>
                  )}
                  {action.hint && (
                    <span className="ml-auto shrink-0 text-xs text-faint">{action.hint}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          ))}
          {found.length > SHOWN && (
            <p className="p-2.5 text-faint">
              and {found.length - SHOWN} more. Type more to find them.
            </p>
          )}
        </Command.List>
      </Command>
    </Dialog>
  );
}
