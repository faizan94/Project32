import { PRODUCT } from '@p32/core';
import clsx from 'clsx';
import { ArrowUp, Mic, Square, X } from 'lucide-react';
import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { openQuestion } from '../../design/ask.tsx';
import { useTopDialog } from '../../design/Dialog.tsx';
import { Input } from '../../design/Field.tsx';
import { Segmented } from '../../design/Segmented.tsx';
import { useCoveredWidth } from '../../state/narrow.ts';
import { usePlace } from '../../state/place.ts';
import { useSettings } from '../../state/settings.ts';
import { MAX_TEXT, type Phase } from './call.ts';
import { browserEars, canDictate, useOnDevice } from './recognition.ts';
import { browserVoice } from './speech.ts';
import { holdWithSpace } from './space.ts';
import { hangUp, setOpenMic, talk, talkTo, useCall } from './store.ts';
import { VoiceChoice } from './VoiceChoice.tsx';

/** Always at the bottom of the page. While the talk is on, what is said stands above it. */
export function TalkBar() {
  const on = useCall((store) => store.on);
  const dialog = useTopDialog();
  const covered = useCoveredWidth();
  // Only a browser that can listen needs the key.
  useEffect(() => (browserEars ? holdWithSpace(talk) : undefined), []);
  // In a dialog the talk goes on there.
  const isElsewhere = on && dialog !== null;
  return (
    <div className="relative z-20 flex h-(--talk-height) shrink-0 items-center border-t border-edge bg-surface px-3">
      {!isElsewhere && (
        <>
          {on && (
            <div
              style={{ right: covered }}
              className="pointer-events-none absolute bottom-full left-0 flex justify-center px-3 pb-3"
            >
              <TalkPanel />
            </div>
          )}
          <div className="mx-auto w-full max-w-2xl">
            <TalkRow />
          </div>
        </>
      )}
    </div>
  );
}

/** The same in a dialog, which blocks the rest of the page. */
export function DialogTalk() {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-3">
      <TalkPanel>
        <TalkRow inDialog />
      </TalkPanel>
    </div>
  );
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

function TalkPanel({ children }: { children?: ReactNode }) {
  const { live, heard, reply, problem, noMic } = useCall((store) => store.state);
  const inReview = usePlace((place) => place.reviewId !== null);
  const said = live || heard;
  return (
    <section
      aria-label={talkTo}
      className="appear pointer-events-auto w-full max-w-md space-y-2.5 rounded-panel border border-edge-strong bg-surface p-3 shadow-float"
    >
      {!said && !reply && !problem && (
        <p className="text-soft">
          {inReview
            ? 'Try "next point", "show the code" or "what changed here?"'
            : 'Try "open billing", "start a change" or "what does this do?"'}
        </p>
      )}
      {said && (
        <p className={clsx('[overflow-wrap:anywhere]', live ? 'text-faint' : 'text-soft')}>
          <span className="text-faint">You: </span>
          {said}
        </p>
      )}
      {reply && (
        <div aria-live="polite" className="max-h-48 overflow-auto">
          <p className="text-faint">{PRODUCT.name}:</p>
          <Markdown text={reply} />
        </div>
      )}
      {problem && <p className="text-removed [overflow-wrap:anywhere]">{problem}</p>}
      <MicChoice />
      {browserEars && browserVoice && !noMic && <VoiceChoice />}
      {children}
    </section>
  );
}

function TalkRow({ inDialog = false }: { inDialog?: boolean }) {
  const { on, state, call } = useCall();
  const { phase, status, noMic } = state;
  const busy = phase === 'thinking' || phase === 'answering';
  return (
    <div
      className="flex items-center gap-2"
      onKeyDown={(event) => !MOVING_KEYS.has(event.key) && call?.interrupt()}
    >
      {on && (
        <>
          <span aria-hidden className="call-orb" data-phase={phase} />
          <p role="status" className="max-w-52 shrink-0 truncate font-semibold">
            {status || ((noMic || !canDictate) && silent[phase]) || labels[phase]}
          </p>
        </>
      )}
      {canDictate && <HoldButton />}
      <TypeIt inDialog={inDialog} />
      {busy && (
        <Button icon={Square} onClick={() => call?.interrupt()}>
          Stop
        </Button>
      )}
      {on && (
        <IconButton
          icon={X}
          label="End the talk"
          onClick={hangUp}
          className="bg-removed/15 text-removed hover:bg-removed/25 hover:text-removed"
        />
      )}
    </div>
  );
}

function HoldButton() {
  const held = useCall((store) => store.state.held);
  // The bar can go away while the button is down.
  useEffect(() => talk.release, []);
  return (
    <IconButton
      icon={Mic}
      label="Hold to talk"
      aria-pressed={held}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        talk.hold();
      }}
      onPointerUp={talk.release}
      onPointerCancel={talk.release}
      className={clsx('size-8 bg-hover', held && 'bg-removed/15 text-removed')}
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

function TypeIt({ inDialog }: { inDialog: boolean }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // The bar moves into a dialog and back. A dialog with its own fields keeps the focus.
  useEffect(() => {
    const { typing } = useCall.getState();
    if (typing && (!inDialog || openQuestion())) input.current?.focus();
  }, [inDialog]);
  const send = (event: SubmitEvent) => {
    event.preventDefault();
    if (text.trim() === '') return;
    talk.hear(text);
    setText('');
  };
  return (
    <form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={send}>
      <Input
        ref={input}
        data-call-input
        aria-label={talkTo}
        placeholder={
          canDictate ? 'Ask or say what to do. Hold Space to talk.' : 'Ask or say what to do'
        }
        maxLength={MAX_TEXT}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <IconButton type="submit" icon={ArrowUp} label="Send" disabled={text.trim() === ''} />
    </form>
  );
}
