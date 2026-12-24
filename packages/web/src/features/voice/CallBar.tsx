import { PRODUCT } from '@p32/core';
import clsx from 'clsx';
import { ArrowUp, Mic, Square, X } from 'lucide-react';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { openQuestion } from '../../design/ask.tsx';
import { useTopDialog } from '../../design/Dialog.tsx';
import { Input } from '../../design/Field.tsx';
import { Segmented } from '../../design/Segmented.tsx';
import { useCoveredWidth } from '../../state/narrow.ts';
import { useSettings } from '../../state/settings.ts';
import { MAX_TEXT, type Phase } from './call.ts';
import { browserEars, canDictate, useOnDevice } from './recognition.ts';
import { browserVoice } from './speech.ts';
import { hangUp, setOpenMic, talkTo, useCall } from './store.ts';
import { VoiceChoice } from './VoiceChoice.tsx';

/** The bar on the map. Gives way to the one in a dialog when a dialog is open. */
export function MapCallBar() {
  const on = useCall((store) => store.on);
  const dialog = useTopDialog();
  return on && !dialog && <CallBar />;
}

const byTyping = `${talkTo} by typing`;
const labels: Record<Phase, string> = {
  waiting: `Hold Space to talk to ${PRODUCT.name}`,
  listening: 'Listening',
  thinking: `${PRODUCT.name} is thinking`,
  answering: `${PRODUCT.name} is speaking`,
};

/** Without a microphone it does not speak either. */
const silent: Partial<Record<Phase, string>> = {
  waiting: byTyping,
  answering: `${PRODUCT.name} is answering`,
};

/** Keys that only move around must not cut an answer off. */
const MOVING_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta']);

export function CallBar({ inDialog = false }: { inDialog?: boolean }) {
  const { state, call } = useCall();
  const covered = useCoveredWidth();
  const { phase, status, live, heard, reply, problem, noMic } = state;
  const said = live || heard;
  const busy = phase === 'thinking' || phase === 'answering';
  return (
    <div
      style={{ right: inDialog ? 0 : covered }}
      className={clsx(
        'pointer-events-none bottom-4 left-0 z-20 flex justify-center pr-3',
        inDialog ? 'fixed pl-3' : 'absolute pl-14',
      )}
    >
      <section
        aria-label={talkTo}
        onKeyDown={(event) => !MOVING_KEYS.has(event.key) && call?.interrupt()}
        className="appear pointer-events-auto w-full max-w-md space-y-2.5 rounded-panel border border-edge-strong bg-surface p-3 shadow-float"
      >
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="call-orb" data-phase={phase} />
          <p role="status" className="min-w-0 flex-1 truncate font-semibold">
            {status || ((noMic || !canDictate) && silent[phase]) || labels[phase]}
          </p>
          {busy && (
            <Button icon={Square} onClick={() => call?.interrupt()}>
              Stop
            </Button>
          )}
          <IconButton
            icon={X}
            label="End the talk"
            onClick={hangUp}
            className="bg-removed/15 text-removed hover:bg-removed/25 hover:text-removed"
          />
        </div>
        {!said && !reply && !problem && (
          <p className="text-soft">
            Try &quot;open billing&quot;, &quot;next file&quot; or &quot;what is risky here?&quot;
          </p>
        )}
        {said && (
          <p className={clsx('[overflow-wrap:anywhere]', live ? 'text-faint' : 'text-soft')}>
            <span className="text-faint">You: </span>
            {said}
          </p>
        )}
        {reply && (
          <div aria-live="polite" className="max-h-32 overflow-auto">
            <p className="text-faint">{PRODUCT.name}:</p>
            <Markdown text={reply} />
          </div>
        )}
        {problem && <p className="text-removed [overflow-wrap:anywhere]">{problem}</p>}
        <div className="flex items-center gap-1.5">
          {canDictate && <HoldButton />}
          <TypeIt inDialog={inDialog} onSend={(text) => call?.hear(text)} />
        </div>
        <MicChoice />
        {browserEars && browserVoice && !noMic && <VoiceChoice />}
      </section>
    </div>
  );
}

function HoldButton() {
  const { state, call } = useCall();
  // The bar can go away while the button is down.
  useEffect(() => () => call?.release(), [call]);
  return (
    <IconButton
      icon={Mic}
      label="Hold to talk"
      aria-pressed={state.held}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        call?.hold();
      }}
      onPointerUp={() => call?.release()}
      onPointerCancel={() => call?.release()}
      className={clsx('size-8 bg-hover', state.held && 'bg-removed/15 text-removed')}
    />
  );
}

/** Which way the microphone works, and where the sound goes. */
function MicChoice() {
  const { openMic } = useSettings();
  const { onDevice } = useOnDevice();
  if (!canDictate)
    return (
      <p className="text-xs text-faint">
        This browser cannot listen. Chrome and Edge can. Here you type to {PRODUCT.name} instead.
      </p>
    );
  return (
    <div className="flex items-center gap-2.5">
      <Segmented
        label="Microphone"
        value={openMic ? 'open' : 'hold'}
        options={[
          { value: 'hold', label: 'Hold to talk', hint: 'Listens only while you hold' },
          { value: 'open', label: 'Open mic', hint: 'Listens during the whole talk' },
        ]}
        onChange={(value) => setOpenMic(value === 'open')}
      />
      <p className="min-w-0 flex-1 text-xs text-faint">
        {onDevice
          ? `What you say to ${PRODUCT.name} becomes text on this device.`
          : `What you say to ${PRODUCT.name} is sent to your browser's speech service.`}
      </p>
    </div>
  );
}

function TypeIt({ inDialog, onSend }: { inDialog: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // The bar moves into a dialog and back. A dialog with its own fields keeps the focus.
  useEffect(() => {
    const { typing } = useCall.getState();
    if (inDialog ? typing && openQuestion() : typing || !canDictate) input.current?.focus();
  }, [inDialog]);
  const send = (event: SubmitEvent) => {
    event.preventDefault();
    if (text.trim() === '') return;
    onSend(text);
    setText('');
  };
  return (
    <form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={send}>
      <Input
        ref={input}
        data-call-input
        aria-label="Type instead of talking"
        placeholder={canDictate ? 'Or type it' : 'Type what you want'}
        maxLength={MAX_TEXT}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <IconButton type="submit" icon={ArrowUp} label="Send" disabled={text.trim() === ''} />
    </form>
  );
}
