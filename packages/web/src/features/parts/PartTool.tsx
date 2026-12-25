import { type Part, REST_PART } from '@p32/core';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { editOverlay } from '../../api/overlay.ts';
import { ask } from '../../design/ask.tsx';
import { Button } from '../../design/Button.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import { go } from '../../state/place.ts';
import type { Workspace } from '../../state/workspace.ts';
import { ownMark, putPart, removePart } from './edits.ts';
import { PartFields } from './PartFields.tsx';
import { usePartsDialog } from './store.ts';

/** Changes one part of the product. */
export function PartTool({ target, workspace }: ToolProps) {
  if (target.kind !== 'box') return null;
  if (target.box.id === REST_PART)
    return (
      <div className="space-y-3 p-4">
        <p className="text-soft">These files are in no other part.</p>
        <Button icon={Plus} onClick={() => usePartsDialog.setState({ open: 'add' })}>
          Add a part for them
        </Button>
      </div>
    );
  const part = workspace.parts.find(({ id }) => id === target.box.id);
  // A new key drops what was typed once something else changed the part.
  return part && <PartForm key={JSON.stringify(part)} part={ownMark(part)} workspace={workspace} />;
}

function PartForm({ part, workspace }: { part: Part; workspace: Workspace }) {
  const [draft, setDraft] = useState(part);
  const { parts, map } = workspace;
  const isChanged = JSON.stringify(draft) !== JSON.stringify(part);
  const title = draft.title.trim();
  const remove = async () => {
    const yes = await ask({
      title: `Delete "${part.title}"?`,
      body: 'Its notes are deleted too. The code is not touched and goes to "Everything else".',
      confirm: 'Delete part',
      danger: true,
    });
    if (yes === null) return;
    go({ selection: null });
    editOverlay((overlay) => removePart(overlay, parts, part.id));
  };
  return (
    <form
      className="space-y-4 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title && isChanged)
          editOverlay((overlay) => putPart(overlay, parts, { ...draft, title }));
      }}
    >
      <PartFields part={draft} boxes={map.boxes} onChange={setDraft} />
      <div className="flex gap-2 border-t border-edge pt-4">
        <Button type="submit" variant="primary" disabled={!title || !isChanged}>
          Save
        </Button>
        <Button icon={Trash2} variant="ghost" onClick={() => void remove()}>
          Delete
        </Button>
      </div>
    </form>
  );
}
