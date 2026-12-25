import type { Part } from '@p32/core';
import { ChevronDown, HardHat, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAi } from '../../api/ai.ts';
import { editOverlay } from '../../api/overlay.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { plural } from '../../design/format.ts';
import { Failed, Loading, Working } from '../../design/States.tsx';
import { go } from '../../state/place.ts';
import { useWorkspaceOrNull, type Workspace } from '../../state/workspace.ts';
import { keepDraft, newPart, putIn, putPart } from './edits.ts';
import { PartFields } from './PartFields.tsx';
import { askDraft, closeParts, useDraft, usePartsDialog } from './store.ts';

export function PartsDialog() {
  const open = usePartsDialog((state) => state.open);
  const workspace = useWorkspaceOrNull();
  if (!workspace || !open) return null;
  return open === 'add' ? <AddDialog {...workspace} /> : <DraftDialog {...workspace} />;
}

function AddDialog({ map, parts }: Workspace) {
  const [part, setPart] = useState(newPart);
  const title = part.title.trim();
  const isReady = title !== '' && part.covers.length > 0;
  return (
    <Dialog title="Add a part" onClose={closeParts}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isReady) return;
          editOverlay((overlay) => putPart(overlay, parts, { ...part, title }));
          closeParts();
          go({ floor: 'business', selection: { kind: 'box', id: part.id }, tool: null });
        }}
      >
        <PartFields part={part} boxes={map.boxes} onChange={setPart} />
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={closeParts}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!isReady}>
            Add the part
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DraftDialog(workspace: Workspace) {
  const { ready, reason, model } = useAi();
  const { running, data, error } = useDraft();
  const asked = useRef(false);
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    void askDraft(model);
  }, [ready, model]);
  return (
    <Dialog title="Let the AI name the parts" onClose={closeParts} wide>
      {!ready && (reason ? <AiOff reason={reason} /> : <Loading />)}
      {running && <Working label="Reading the project" onCancel={closeParts} />}
      {error && (
        <>
          <p>The AI did not answer. Your parts stay as they are.</p>
          <Failed error={error} onRetry={() => void askDraft(model)} />
        </>
      )}
      {!running && !error && asked.current && data && (
        <DraftList workspace={workspace} drafted={data.parts} />
      )}
    </Dialog>
  );
}

/** The person corrects the draft here. Nothing is saved before "Keep these parts". */
function DraftList({ workspace, drafted }: { workspace: Workspace; drafted: Part[] }) {
  const { map, parts: shown } = workspace;
  // Parts the person made or changed before stay, so they are not part of the draft.
  const mine = shown.filter((part) => part.by === 'person');
  const [parts, setParts] = useState(() =>
    drafted.filter((part) => !mine.some(({ id }) => id === part.id)),
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const isReady = parts.every((part) => part.title.trim() !== '');
  return (
    <div className="space-y-4">
      <p className="text-soft">
        The AI made this list. Correct it before you keep it.
        {mine.length > 0 && ` ${mine.map(({ title }) => title).join(', ')}: yours, stays as it is.`}
      </p>
      <ul className="divide-y divide-edge rounded-control border border-edge">
        {parts.map((part) => (
          <li key={part.id} className="px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-expanded={openId === part.id}
                onClick={() => setOpenId(openId === part.id ? null : part.id)}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-small text-left"
              >
                <ChevronDown
                  size={14}
                  className={openId === part.id ? 'shrink-0' : 'shrink-0 -rotate-90'}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-semibold">
                    {part.title || 'No name'}
                    {part.risky && (
                      <span className="flex items-center gap-1 text-xs font-normal text-changed">
                        <HardHat size={12} aria-hidden /> Needs an engineer
                      </span>
                    )}
                  </span>
                  <span className="block text-soft">{part.summary}</span>
                  <span className="block truncate text-xs text-faint">
                    {part.covers.join(', ')}
                  </span>
                </span>
              </button>
              <IconButton
                icon={Trash2}
                label={`Leave out ${part.title}`}
                onClick={() => setParts(parts.filter(({ id }) => id !== part.id))}
              />
            </div>
            {openId === part.id && (
              <div className="py-3 pl-5.5">
                <PartFields
                  part={part}
                  boxes={map.boxes}
                  onChange={(next) => setParts(putIn(parts, next))}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-faint">{plural(parts.length, 'part')}</span>
        <Button variant="ghost" onClick={closeParts}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!isReady || parts.length === 0}
          onClick={() => {
            editOverlay((overlay) => keepDraft(overlay, map, shown, parts));
            closeParts();
            go({ floor: 'business', selection: null });
          }}
        >
          Keep these parts
        </Button>
      </div>
    </div>
  );
}
