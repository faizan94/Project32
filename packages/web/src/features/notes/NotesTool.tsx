import type { Note } from '@p32/core';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { editOverlay } from '../../api/overlay.ts';
import { useProject } from '../../api/queries.ts';
import { ask } from '../../design/ask.tsx';
import { Badge } from '../../design/Badge.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { TextArea } from '../../design/Field.tsx';
import { dateTime } from '../../design/format.ts';
import { Segmented } from '../../design/Segmented.tsx';
import { Empty } from '../../design/States.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import { addNote, notesOn, removeNote } from './edits.ts';

type Kind = Note['kind'];
const kinds: { value: Kind; label: string }[] = [
  { value: 'note', label: 'Note' },
  { value: 'decision', label: 'Decision' },
];

export function NotesTool({ target, workspace }: ToolProps) {
  const { data: project } = useProject();
  const targetId = target.kind === 'box' ? target.box.id : target.id;
  const notes = notesOn(workspace.overlay, targetId);
  const add = (kind: Kind, text: string) => {
    const reviewId = workspace.review?.state.review.id;
    const note: Note = {
      id: crypto.randomUUID(),
      targetId,
      targetKind: target.kind,
      kind,
      text,
      author: project?.user ?? '',
      createdAt: new Date().toISOString(),
      ...(reviewId ? { reviewId } : {}),
    };
    editOverlay((overlay) => addNote(overlay, note));
  };
  return (
    <div className="space-y-4 p-4">
      <NoteForm onAdd={add} />
      {notes.length === 0 ? (
        <Empty title="No notes yet">
          Write down what you learned, or a decision and its reason.
        </Empty>
      ) : (
        <ul className="divide-y divide-edge">
          {notes.map((note) => (
            <NoteItem key={note.id} note={note} />
          ))}
        </ul>
      )}
    </div>
  );
}

function NoteForm({ onAdd }: { onAdd: (kind: Kind, text: string) => void }) {
  const [kind, setKind] = useState<Kind>('note');
  const [text, setText] = useState('');
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() === '') return;
        onAdd(kind, text.trim());
        setText('');
      }}
    >
      <TextArea
        autoFocus
        rows={3}
        aria-label={kind === 'note' ? 'Note' : 'Decision'}
        placeholder={kind === 'note' ? 'Write a note' : 'What did you decide, and why?'}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex items-center justify-between">
        <Segmented label="Kind" value={kind} options={kinds} onChange={setKind} />
        <Button type="submit" variant="primary" disabled={text.trim() === ''}>
          Save {kind}
        </Button>
      </div>
    </form>
  );
}

function NoteItem({ note }: { note: Note }) {
  const remove = async () => {
    const yes = await ask({
      title: `Delete this ${note.kind}?`,
      body: note.text,
      confirm: 'Delete',
      danger: true,
    });
    if (yes !== null) editOverlay((overlay) => removeNote(overlay, note.id));
  };
  return (
    <li className="appear group space-y-1 py-3">
      <div className="flex items-center gap-2 text-xs text-faint">
        {note.kind === 'decision' && <Badge tone="accent">Decision</Badge>}
        <span className="flex-1 truncate">
          {note.author && `${note.author}, `}
          {dateTime(note.createdAt)}
          {note.reviewId && ', in a review'}
        </span>
        <IconButton icon={Trash2} label={`Delete ${note.kind}`} onClick={() => void remove()} />
      </div>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{note.text}</p>
    </li>
  );
}
