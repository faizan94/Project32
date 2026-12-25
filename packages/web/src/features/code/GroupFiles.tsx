import { type Box, filesUnder, type MapIndex } from '@p32/core';
import { ChevronRight, FileCode2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Input } from '../../design/Field.tsx';
import { plural } from '../../design/format.ts';
import { Empty } from '../../design/States.tsx';
import { revealBox } from '../../state/navigate.ts';

const SHOWN = 300;
const SYMBOLS_SHOWN = 12;

/** The files inside a group and what they offer to others. */
export function GroupFiles({ box, index }: { box: Box; index: MapIndex }) {
  const [filter, setFilter] = useState('');
  const files = useMemo(
    () => filesUnder(index, box.id).toSorted((a, b) => (a.path < b.path ? -1 : 1)),
    [index, box.id],
  );
  if (files.length === 0) return <Empty title="No files in this part" />;
  const wanted = filter.toLowerCase();
  const found = files.filter(
    (file) =>
      file.path.toLowerCase().includes(wanted) ||
      file.symbols?.some((symbol) => symbol.name.toLowerCase().includes(wanted)),
  );
  return (
    <div className="space-y-2 p-4">
      {files.length > 8 && (
        <Input
          type="search"
          aria-label="Filter files"
          placeholder="Filter by file, function or type"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      <ul>
        {found.slice(0, SHOWN).map((file) => (
          <FileRow
            key={file.id}
            file={file}
            onOpen={() => revealBox(index, file.id, { tool: 'code' })}
          />
        ))}
      </ul>
      {found.length === 0 && <Empty title="No file fits that text" />}
      {found.length > SHOWN && <p className="text-faint">and {found.length - SHOWN} more</p>}
    </div>
  );
}

function FileRow({ file, onOpen }: { file: Box; onOpen: () => void }) {
  const names = (file.symbols ?? [])
    .filter((symbol) => symbol.exported)
    .map((symbol) => symbol.name);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group -mx-2 flex w-[calc(100%+1rem)] items-start gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-hover"
      >
        <FileCode2 size={14} className="mt-0.5 shrink-0 text-faint" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate" title={file.path}>
            {file.title}
          </span>
          {names.length > 0 && (
            <span className="flex gap-1.5 text-tiny text-faint" title={names.join(', ')}>
              <span className="truncate font-mono">{names.slice(0, SYMBOLS_SHOWN).join(', ')}</span>
              {names.length > SYMBOLS_SHOWN && (
                <span className="shrink-0">and {names.length - SYMBOLS_SHOWN} more</span>
              )}
            </span>
          )}
        </span>
        <span className="shrink-0 text-xs text-faint">{plural(file.lineCount, 'line')}</span>
        <ChevronRight
          size={14}
          className="mt-0.5 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden
        />
      </button>
    </li>
  );
}
