import { type Box, type MapDoc, realizedBy } from '@p32/core';
import { Pencil, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import { Badge } from '../../design/Badge.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { Input } from '../../design/Field.tsx';
import { Notice } from '../../design/States.tsx';
import { statusLabel, statusTone } from '../../design/tone.ts';
import type { ToolProps } from '../../plugins/types.ts';
import { revealBox } from '../../state/navigate.ts';
import { go } from '../../state/place.ts';
import { linkGoal, removeGoal, unlinkGoal } from './edits.ts';
import { editGoal } from './GoalDialog.tsx';
import { affectedGoals } from './goals.ts';

/** One goal: which boxes carry it out, and whether the change under review touches them. */
export function GoalTool({ target, workspace }: ToolProps) {
  const affected = useMemo(() => affectedGoals(workspace), [workspace]);
  if (target.kind !== 'box') return null;
  const goal = target.box;
  const { map, index, review } = workspace;
  const linked = realizedBy(map, goal.id).flatMap((id) => index.byId.get(id) ?? []);
  const remove = async () => {
    const yes = await ask({
      title: `Delete "${goal.title}"?`,
      body: 'Its links to boxes and its notes are deleted too. The code is not touched.',
      confirm: 'Delete goal',
      danger: true,
    });
    if (yes === null) return;
    go({ selection: null });
    editOverlay((overlay) => removeGoal(overlay, goal.id));
  };
  return (
    <div className="space-y-5 p-4">
      {affected.has(goal.id) && (
        <Notice tone="changed">The change under review touches this goal.</Notice>
      )}
      <section className="space-y-2">
        <h3 className="font-semibold">Carried out by</h3>
        {linked.length === 0 && (
          <p className="text-faint">
            No boxes yet. Link the parts of the system that make this goal true.
          </p>
        )}
        <ul>
          {linked.map((box) => {
            const status = review?.diff.boxes[box.id]?.status;
            return (
              <li key={box.id} className="flex items-center gap-2">
                <BoxButton box={box} onClick={() => revealBox(index, box.id)} />
                {status && <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>}
                <IconButton
                  icon={X}
                  label={`Unlink ${box.title}`}
                  onClick={() => editOverlay((overlay) => unlinkGoal(overlay, goal.id, box.id))}
                />
              </li>
            );
          })}
        </ul>
        <BoxPicker
          map={map}
          taken={linked}
          onPick={(box) => editOverlay((overlay) => linkGoal(overlay, goal.id, box.id))}
        />
        {linked.length > 0 && (
          <Button onClick={() => go({ floor: 'architecture' })}>
            Show on the architecture floor
          </Button>
        )}
      </section>
      <div className="flex gap-2 border-t border-edge pt-4">
        <Button icon={Pencil} onClick={() => editGoal(goal)}>
          Edit
        </Button>
        <Button icon={Trash2} variant="ghost" onClick={() => void remove()}>
          Delete
        </Button>
      </div>
    </div>
  );
}

function BoxButton({ box, onClick }: { box: Box; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-control px-2 text-left transition-colors hover:bg-hover"
    >
      <span className="shrink-0">{box.title}</span>
      <span className="min-w-0 truncate text-xs text-faint">
        {box.path.includes('~') ? '' : box.path}
      </span>
    </button>
  );
}

const SHOWN = 8;

function BoxPicker({
  map,
  taken,
  onPick,
}: {
  map: MapDoc;
  taken: Box[];
  onPick: (box: Box) => void;
}) {
  const [text, setText] = useState('');
  const wanted = text.trim().toLowerCase();
  const found = wanted
    ? map.boxes
        .filter((box) => box.kind !== 'goal' && !taken.includes(box))
        .filter((box) => `${box.title} ${box.path}`.toLowerCase().includes(wanted))
        .toSorted((a, b) => a.path.length - b.path.length)
        .slice(0, SHOWN)
    : [];
  return (
    <div className="space-y-1">
      <Input
        type="search"
        aria-label="Find a box to link"
        placeholder="Find a box to link"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {found.map((box) => (
        <div key={box.id} className="flex">
          <BoxButton
            box={box}
            onClick={() => {
              onPick(box);
              setText('');
            }}
          />
        </div>
      ))}
      {wanted && found.length === 0 && <p className="px-2 text-faint">No box fits that text.</p>}
    </div>
  );
}
