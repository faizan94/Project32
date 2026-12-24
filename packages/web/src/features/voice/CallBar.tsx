import clsx from 'clsx';
import { ArrowUp, Mic, MicOff, PhoneOff } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { IconButton } from '../../design/Button.tsx';
import { useTopDialog } from '../../design/Dialog.tsx';
import { Input } from '../../design/Field.tsx';
import { useCoveredWidth } from '../../state/narrow.ts';
import type { Phase } from './call.ts';
import { canDictate } from './recognition.ts';
import { hangUp, useCall } from './store.ts';

/** The bar on the map. Gives way to the one in a dialog when a dialog is open. */
export function MapCallBar() {
  const on = useCall((store) => store.on);
  const dialog = useTopDialog();
  return on && !dialog && <CallBar />;
}

const labels: Record<Phase, string> = {
  waiting: 'By typing',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

export function CallBar({ inDialog = false }: { inDialog?: boolean }) {
  const { state, call } = useCall();
  const covered = useCoveredWidth();
  const { phase, live, heard, reply, problem, muted, noMic } = state;
  const silent = muted || noMic;
  const said = live || heard;
  return (
    <div
      style={{ right: inDialog ? 0 : covered }}
      className={clsx(
        'pointer-events-none bottom-4 left-0 z-20 flex justify-center pr-3',
        inDialog ? 'fixed pl-3' : 'absolute pl-14',
      )}
    >
      <section
        aria-label="Call"
        className="appear pointer-events-auto w-full max-w-md space-y-2.5 rounded-panel border border-edge-strong bg-surface p-3 shadow-float"
      >
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="call-orb" data-phase={phase} />
          <p role="status" className="flex-1 font-semibold">
            {muted ? 'Muted' : labels[phase]}
          </p>
          {canDictate && (
            <IconButton
              icon={silent ? MicOff : Mic}
              label={noMic ? 'Try the microphone again' : muted ? 'Unmute' : 'Mute'}
              aria-pressed={silent}
              onClick={() => call?.toggleMute()}
            />
          )}
          <IconButton
            icon={PhoneOff}
            label="Hang up"
            onClick={hangUp}
            className="bg-removed/15 text-removed hover:bg-removed/25 hover:text-removed"
          />
        </div>
        {!said && !reply && !problem && <Intro />}
        {said && (
          <p className={clsx('[overflow-wrap:anywhere]', live ? 'text-faint' : 'text-soft')}>
            <span className="text-faint">You: </span>
            {said}
          </p>
        )}
        {reply && (
          <div aria-live="polite" className="max-h-32 overflow-auto">
            <Markdown text={reply} />
          </div>
        )}
        {problem && <p className="text-removed [overflow-wrap:anywhere]">{problem}</p>}
        <TypeIt focus={!canDictate && !inDialog} onSend={(text) => call?.hear(text)} />
      </section>
    </div>
  );
}

function Intro() {
  return (
    <div className="space-y-1 text-soft">
      <p>Try &quot;open billing&quot;, &quot;next file&quot; or &quot;what is risky here?&quot;</p>
      <p className="text-xs text-faint">
        {canDictate
          ? 'The browser turns your voice into text. Some browsers use an online service for that.'
          : 'This browser cannot listen. Chrome and Edge can. Here you type instead.'}
      </p>
    </div>
  );
}

function TypeIt({ focus, onSend }: { focus: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const send = (event: SubmitEvent) => {
    event.preventDefault();
    if (text.trim() === '') return;
    onSend(text);
    setText('');
  };
  return (
    <form className="flex items-center gap-1.5" onSubmit={send}>
      <Input
        autoFocus={focus}
        aria-label="Type instead of talking"
        placeholder={canDictate ? 'Or type it' : 'Type what you want'}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <IconButton type="submit" icon={ArrowUp} label="Send" disabled={text.trim() === ''} />
    </form>
  );
}
