import type { MapIndex } from '@p32/core';
import { ArrowRight, Pencil, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import { Badge } from '../../design/Badge.tsx';
import { Button } from '../../design/Button.tsx';
import { plural } from '../../design/format.ts';
import type { ToolProps } from '../../plugins/types.ts';
import { parseLineId } from '../../state/lines.ts';
import { revealBox } from '../../state/navigate.ts';
import { go } from '../../state/place.ts';
import { putLink, removeLink } from './edits.ts';
import { underlyingLines } from './underlying.ts';

const SHOWN = 200;

/** Shows why two boxes are connected and which files make the connection. */
export function ConnectionTool({ target, workspace }: ToolProps) {
  const { map, index, overlay, review } = workspace;
  const lines = useMemo(() => {
    const ends = target.kind === 'line' ? parseLineId(target.id) : null;
    return ends ? underlyingLines(map, index, ends) : [];
  }, [target, map, index]);
  if (target.kind !== 'line') return null;
  const own = overlay.links.find((link) => link.id === target.id);
  const imports = lines.filter((line) => line.kind === 'import');
  return (
    <div className="space-y-5 p-4">
      {own && <DrawnLine id={own.id} from={own.from} to={own.to} reason={own.reason ?? ''} />}
      {!own && imports.length > 0 && (
        <p className="text-soft">
          {plural(imports.length, 'import')} in the code make this connection.
        </p>
      )}
      {!own && (
        <ul className="space-y-1">
          {lines.slice(0, SHOWN).map((line) => {
            const change = review?.diff.lines[line.id];
            return (
              <li key={line.id} className="flex items-center gap-1.5">
                <BoxLink id={line.from} index={index} />
                <ArrowRight size={12} className="shrink-0 text-faint" aria-label="uses" />
                <BoxLink id={line.to} index={index} />
                {change && <Badge tone={change}>{change === 'added' ? 'New' : 'Removed'}</Badge>}
                {line.reason && <span className="text-soft">{line.reason}</span>}
              </li>
            );
          })}
          {lines.length > SHOWN && <li className="text-faint">and {lines.length - SHOWN} more</li>}
        </ul>
      )}
    </div>
  );
}

function BoxLink({ id, index }: { id: string; index: MapIndex }) {
  const box = index.byId.get(id);
  return (
    <button
      type="button"
      title={box?.path}
      onClick={() => revealBox(index, id)}
      className="min-w-0 truncate rounded-small px-1 font-mono text-xs text-soft transition-colors hover:bg-hover hover:text-ink"
    >
      {box?.title ?? id}
    </button>
  );
}

function DrawnLine({
  id,
  from,
  to,
  reason,
}: {
  id: string;
  from: string;
  to: string;
  reason: string;
}) {
  const change = async () => {
    const next = await ask({
      title: 'Change the reason',
      confirm: 'Save',
      input: { label: 'Why are they connected?', initial: reason, required: true },
    });
    if (next !== null) editOverlay((overlay) => putLink(overlay, from, to, next));
  };
  const remove = async () => {
    const yes = await ask({
      title: 'Delete this line?',
      body: 'Its reason and notes are deleted too.',
      confirm: 'Delete line',
      danger: true,
    });
    if (yes === null) return;
    go({ selection: null });
    editOverlay((overlay) => removeLink(overlay, id));
  };
  return (
    <div className="space-y-3">
      <p className="text-soft">You drew this line.</p>
      <p className="text-sm">{reason}</p>
      <div className="flex gap-2">
        <Button icon={Pencil} onClick={() => void change()}>
          Change reason
        </Button>
        <Button icon={Trash2} variant="ghost" onClick={() => void remove()}>
          Delete line
        </Button>
      </div>
    </div>
  );
}
