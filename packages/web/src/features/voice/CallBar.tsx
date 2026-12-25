import clsx from 'clsx';
import { ArrowUp, Mic, Square, X } from 'lucide-react';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { openQuestion } from '../../design/ask.tsx';
import { useTopDialog } from '../../design/Dialog.tsx';
import { Input } from '../../design/Field.tsx';
import { usePlace } from '../../state/place.ts';
import { useSettings } from '../../state/settings.ts';
import { MAX_TEXT, type Phase } from './call.ts';
import { closeWithEscape } from './escape.ts';
import { canDictate, useOnDevice } from './recognition.ts';
import { useVoices } from './speech.ts';
import { holdWithSpace } from './space.ts';
import { hangUp, startVoice, talk, useCall, useVoiceOn } from './store.ts';
import { pickVoice, sentTo } from './voices.ts';

/**
 * Always at the bottom of the page. The answer opens above the row and pushes the page up, so it
 * never covers what the person decides on.
 */
export function TalkBar() {
  const on = useCall((store) => store.on);
  const voiceOn = useVoiceOn();
  const dialog = useTopDialog();
  useEffect(closeWithEscape, []);
  useEffect(() => (voiceOn ? holdWithSpace(talk) : undefined), [voiceOn]);
  // In a dialog the talk goes on there.
  const isElsewhere = on && dialog !== null;
  return (
    <div data-talk className="shrink-0 border-t border-edge bg-surface px-3">
      <div className="mx-auto max-w-3xl">
        {on && !isElsewhere && <TalkPanel className="pt-3" />}
        <div className="flex h-(--talk-height) items-center">{!isElsewhere && <TalkRow />}</div>
      </div>
    </div>
  );
}

const card = 'pointer-events-auto rounded-panel border border-edge-strong bg-surface shadow-float';

/** The same in a dialog, which blocks the rest of the page. The answer stands beside the dialog. */
export function DialogTalk() {
  return (
    <div data-talk className="pointer-events-none fixed inset-x-4 bottom-4 z-20">
      <TalkPanel className={clsx(card, 'absolute bottom-0 left-0 w-56 p-3 xl:w-80')} />
      <div className={clsx(card, 'mx-auto max-w-lg px-3 py-2')}>
        <TalkRow inDialog />
      </div>
    </div>
  );
}

/** Whose turn it is. */
const labels: Record<Phase, string> = {
  waiting: 'Hold to talk',
  listening: 'Listening',
  thinking: 'The AI is thinking',
  answering: 'The AI is answering',
};

/** Keys that only move around must not cut an answer off. */
const MOVING_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta']);

function TalkPanel({ className }: { className: string }) {
  const { live, heard, reply, byAi, note, problem } = useCall((store) => store.state);
  const voiceOn = useVoiceOn();
  const inReview = usePlace((place) => place.reviewId !== null);
  const said = live || heard;
  return (
    <section aria-label="Your question and the answer" className={clsx('space-y-2', className)}>
      {!said && !reply && !problem && (
        <p className="text-soft">
          {inReview
            ? 'Try "next point", "show the code" or "what changed here?"'
            : 'Try "open billing", "review a change" or "what does this do?"'}
        </p>
      )}
      {said && (
        <p
          title={said}
          className={clsx(
            'line-clamp-2 [overflow-wrap:anywhere]',
            live ? 'text-faint' : 'text-soft',
          )}
        >
          <span className="text-faint">You: </span>
          {said}
        </p>
      )}
      {reply && (
        // It takes the focus so that the arrow keys can scroll it.
        <div aria-live="polite" tabIndex={0} className="max-h-40 overflow-auto">
          {byAi && <p className="text-faint">AI:</p>}
          <Markdown text={reply} />
        </div>
      )}
      {note && <p className="text-xs text-faint">{note}</p>}
      {problem && <p className="text-removed [overflow-wrap:anywhere]">{problem}</p>}
      {voiceOn && <SoundNote />}
    </section>
  );
}

/** Where the sound goes, and where to change the voice. */
function SoundNote() {
  const { onDevice } = useOnDevice();
  const { voices } = useVoices();
  const chosen = useSettings((settings) => settings.voice);
  const voice = pickVoice(voices, chosen);
  const maker = voice && sentTo(voice);
  return (
    <p className="text-xs text-faint">
      {onDevice
        ? 'What you say becomes text on this device.'
        : "What you say is sent to your browser's speech service."}{' '}
      {maker
        ? `Spoken answers are sent to ${maker} to make the voice.`
        : voice
          ? 'Answers are spoken on this device.'
          : 'This browser has no voice for this language.'}{' '}
      Search has the settings for the voice and the microphone.
    </p>
  );
}

function TalkRow({ inDialog = false }: { inDialog?: boolean }) {
  const { on, state, call } = useCall();
  const voiceOn = useVoiceOn();
  const { phase, status } = state;
  const busy = phase === 'thinking' || phase === 'answering';
  return (
    <div
      className="flex w-full items-center gap-2"
      onKeyDown={(event) => !MOVING_KEYS.has(event.key) && call?.interrupt()}
    >
      {voiceOn && <span aria-hidden className="call-orb" data-phase={phase} />}
      {on && (voiceOn || busy) && (
        <p role="status" className="max-w-52 shrink-0 truncate font-semibold">
          {status || labels[phase]}
        </p>
      )}
      {canDictate && <MicButton />}
      <TypeIt inDialog={inDialog} />
      {busy && (
        <Button icon={Square} onClick={() => call?.interrupt()}>
          Stop
        </Button>
      )}
      {/* The next question starts a new talk, and the AI knows nothing of this one. */}
      {on && <IconButton icon={X} label="Close and forget this talk" onClick={hangUp} />}
    </div>
  );
}

/** The first click turns the voice on. From then on it is held to talk. */
function MicButton() {
  const voiceOn = useVoiceOn();
  const held = useCall((store) => store.state.held);
  // The bar can go away while the button is down.
  useEffect(() => talk.release, []);
  return (
    <IconButton
      icon={Mic}
      label={voiceOn ? 'Hold to talk' : 'Talk instead of typing'}
      aria-pressed={voiceOn ? held : undefined}
      onClick={voiceOn ? undefined : startVoice}
      onPointerDown={(event) => {
        if (!voiceOn) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        talk.hold();
      }}
      onPointerUp={talk.release}
      onPointerCancel={talk.release}
      className={clsx('size-8 bg-hover', held && 'bg-removed/15 text-removed')}
    />
  );
}

const ASK = 'Ask the AI, or type what to do';

function TypeIt({ inDialog }: { inDialog: boolean }) {
  const voiceOn = useVoiceOn();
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
        aria-label={ASK}
        placeholder={voiceOn ? `${ASK}. Hold Space to talk.` : ASK}
        maxLength={MAX_TEXT}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <IconButton type="submit" icon={ArrowUp} label="Send" disabled={text.trim() === ''} />
    </form>
  );
}
