import type { Box, Part } from '@p32/core';
import { FileCode2, Folder, X } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '../../design/Button.tsx';
import { Field, Input, TextArea } from '../../design/Field.tsx';
import { isMadeUp } from '../../state/folders.ts';

const SHOWN = 6;

interface PartFieldsProps {
  part: Part;
  /** All boxes of the map. Folders and files can be put in the part. */
  boxes: Box[];
  onChange: (part: Part) => void;
}

/** What a person can say about a part of the product. */
export function PartFields({ part, boxes, onChange }: PartFieldsProps) {
  const { title, summary, covers, risky } = part;
  return (
    <div className="space-y-4">
      <Field label="Name">
        <Input
          data-autofocus
          value={title}
          placeholder="Billing"
          onChange={(event) => onChange({ ...part, title: event.target.value })}
        />
      </Field>
      <Field label="What does it do?">
        <TextArea
          rows={2}
          value={summary}
          onChange={(event) => onChange({ ...part, summary: event.target.value })}
        />
      </Field>
      <section className="space-y-1.5">
        <h3 className="font-medium text-soft">Folders and files</h3>
        <ul>
          {covers.map((path) => (
            <li key={path} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs" title={path}>
                {path || 'The whole project'}
              </span>
              <IconButton
                icon={X}
                label={`Take out ${path}`}
                onClick={() => onChange({ ...part, covers: covers.filter((one) => one !== path) })}
              />
            </li>
          ))}
        </ul>
        <PathPicker
          boxes={boxes}
          taken={covers}
          onPick={(path) => onChange({ ...part, covers: [...covers, path] })}
        />
      </section>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={risky}
          onChange={(event) => onChange({ ...part, risky: event.target.checked })}
          className="mt-0.5 accent-(--accent)"
        />
        <span>
          Needs an engineer
          <span className="block text-xs text-faint">
            Changes here are marked, so an engineer looks at them.
          </span>
        </span>
      </label>
    </div>
  );
}

interface PathPickerProps {
  boxes: Box[];
  taken: string[];
  onPick: (path: string) => void;
}

function PathPicker({ boxes, taken, onPick }: PathPickerProps) {
  const [text, setText] = useState('');
  const wanted = text.trim().toLowerCase();
  const found = wanted
    ? boxes
        .filter((box) => box.path && !isMadeUp(box) && !taken.includes(box.path))
        .filter((box) => box.path.toLowerCase().includes(wanted))
        .toSorted((a, b) => a.path.length - b.path.length)
    : [];
  const shown = found.slice(0, SHOWN);
  return (
    <div className="space-y-1">
      <Input
        type="search"
        aria-label="Add a folder or file"
        placeholder="Add a folder or file"
        value={text}
        onChange={(event) => setText(event.target.value)}
        // Enter takes the first one. It must not send the form.
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (found[0]) onPick(found[0].path);
          setText('');
        }}
      />
      {shown.map(({ id, kind, path }) => {
        const Icon = kind === 'file' ? FileCode2 : Folder;
        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              onPick(path);
              setText('');
            }}
            className="flex h-7 w-full items-center gap-2 rounded-control px-2 text-left transition-colors hover:bg-hover"
          >
            <Icon size={13} className="shrink-0 text-faint" aria-hidden />
            <span className="min-w-0 truncate font-mono text-xs">{path}</span>
          </button>
        );
      })}
      {found.length > SHOWN && <p className="px-2 text-faint">and {found.length - SHOWN} more</p>}
      {wanted && found.length === 0 && <p className="px-2 text-faint">Nothing fits that text.</p>}
    </div>
  );
}
