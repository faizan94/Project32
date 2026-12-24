import type { ChatMessage } from '@p32/core';
import { ArrowUp, Square } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { useAi } from '../../api/ai.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { TextArea } from '../../design/Field.tsx';
import { Empty, Loading, Notice } from '../../design/States.tsx';
import { Slot } from '../../plugins/registry.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import {
  clearThread,
  emptyThread,
  sendMessage,
  stopAnswer,
  threadKey,
  useThreads,
} from './chat.ts';

export function ChatTool({ target, workspace }: ToolProps) {
  const reviewId = workspace.review?.state.review.id;
  const boxId = target.kind === 'box' ? target.box.id : '';
  const key = threadKey(boxId, reviewId);
  const thread = useThreads((threads) => threads[key]) ?? emptyThread;
  const { ready, reason, model } = useAi();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // New browsers return a promise here, which an effect must not return.
    void end.current?.scrollIntoView({ block: 'end' });
  }, [thread]);
  if (target.kind !== 'box') return null;
  const send = (text: string) =>
    void sendMessage(key, text, {
      boxId,
      ...(reviewId ? { reviewId } : {}),
      ...(model ? { model } : {}),
    });
  const busy = thread.answer !== null;
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
        {thread.messages.length === 0 && (
          <Empty title={`Ask about ${target.box.title}`}>
            The AI also knows the boxes around it.
          </Empty>
        )}
        {thread.messages.map((message, i) => (
          <Message key={i} message={message} />
        ))}
        {busy && (thread.answer ? <Markdown text={thread.answer} /> : <Loading label="Thinking" />)}
        {thread.error && <Notice tone="removed">{thread.error}</Notice>}
        {thread.messages.length > 0 && !busy && (
          <Button variant="ghost" onClick={() => clearThread(key)}>
            Start over
          </Button>
        )}
        <div ref={end} />
      </div>
      <div className="space-y-2 border-t border-edge p-3">
        {reason && <AiOff reason={reason} />}
        <Composer disabled={!ready} busy={busy} onSend={send} onStop={() => stopAnswer(key)} />
      </div>
    </div>
  );
}

function Message({ message }: { message: ChatMessage }) {
  if (message.role === 'assistant') return <Markdown text={message.text} />;
  return (
    <p className="ml-8 w-fit justify-self-end rounded-panel bg-hover px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
      {message.text}
    </p>
  );
}

interface ComposerProps {
  disabled: boolean;
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

function Composer({ disabled, busy, onSend, onStop }: ComposerProps) {
  const [text, setText] = useState('');
  const ready = !disabled && !busy && text.trim() !== '';
  const send = () => {
    if (!ready) return;
    onSend(text.trim());
    setText('');
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  return (
    <div className="flex items-end gap-1.5">
      <TextArea
        autoFocus={!disabled}
        rows={2}
        aria-label="Message"
        placeholder={disabled ? 'Chat needs the AI' : 'Ask a question'}
        disabled={disabled}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {!disabled && <Slot name="dictation" props={{ onText: setText }} />}
      {busy ? (
        <IconButton icon={Square} label="Stop" onClick={onStop} />
      ) : (
        <IconButton icon={ArrowUp} label="Send" disabled={!ready} onClick={send} />
      )}
    </div>
  );
}
