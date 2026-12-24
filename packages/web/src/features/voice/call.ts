import type { CallReply, CallRequest } from '@p32/core';
import type { Action } from '../../plugins/types.ts';
import { isStop, matchAnswer, matchLocal, matchNote } from './match.ts';

// The turns of a call. It knows nothing about the browser, so tests can run it with fakes.

/** waiting: the microphone is off or muted. Typing still works. */
export type Phase = 'waiting' | 'listening' | 'thinking' | 'speaking';

export interface CallState {
  phase: Phase;
  /** Words as they come in, not final yet. */
  live: string;
  heard: string;
  reply: string;
  /** Why something did not work. */
  problem: string;
  muted: boolean;
  /** The microphone does not work. Then the call goes on by typing, without a voice. */
  noMic: boolean;
}

export const startState: CallState = {
  phase: 'waiting',
  live: '',
  heard: '',
  reply: '',
  problem: '',
  muted: false,
  noMic: false,
};

export interface Ears {
  /** Returns a function that stops it. */
  start: (on: {
    onLive: (text: string) => void;
    onHeard: (text: string) => void;
    onProblem: (text: string) => void;
  }) => () => void;
}

export interface Voice {
  /** Returns a function that stops it. onTalk: the person started talking. */
  say: (text: string, on: { onEnd: () => void; onTalk: () => void }) => () => void;
}

/** The normal confirm dialog of the app. */
export interface Questions {
  /** wants: the text it takes. needsText: a required text is still missing. */
  open: () => {
    title: string;
    wants: 'nothing' | 'a note' | 'an answer';
    needsText: boolean;
  } | null;
  type: (text: string) => void;
  /** False when a needed text is missing. */
  confirm: () => boolean;
  cancel: () => void;
  ask: (title: string) => Promise<boolean>;
}

export interface CallDeps {
  /** null when the browser cannot listen. Then the call works by typing. */
  ears: Ears | null;
  voice: Voice | null;
  questions: Questions;
  /** Everything that can be done right now. */
  actions: () => Action[];
  /** The open box and the review. */
  about: () => Pick<CallRequest, 'boxId' | 'reviewId'>;
  ask: (request: CallRequest, signal: AbortSignal) => Promise<CallReply>;
  /** Waits until the page shows the last step, so the commands fit it. */
  settled: () => Promise<void>;
  onChange: (state: CallState) => void;
}

export interface Call {
  hear: (text: string) => void;
  /** Says something that happened outside the conversation, such as an error. */
  announce: (text: string) => void;
  /** Stops the voice. */
  interrupt: () => void;
  toggleMute: () => void;
  end: () => void;
}

/** Enough for the AI to follow, without sending a whole long call. */
const HISTORY_LENGTH = 12;
const HOW_TO_ANSWER = 'Answer "yes, confirm" or "cancel".';

const done = ({ boxId, title }: Action): string => (boxId ? `Here is ${title}.` : `${title}.`);

export function createCall(deps: CallDeps): Call {
  let state = startState;
  let history: CallRequest['history'] = [];
  let ended = false;
  let stopEars: (() => void) | null = null;
  let stopVoice: (() => void) | null = null;
  let thinking: AbortController | null = null;

  const update = (change: Partial<CallState>) => {
    if (ended) return;
    state = { ...state, ...change };
    deps.onChange(state);
  };

  const closeEars = () => {
    stopEars?.();
    stopEars = null;
  };
  const openEars = () => {
    if (ended || state.muted || state.noMic || !deps.ears || stopEars) return;
    stopEars = deps.ears.start({
      onLive: (live) => update({ live }),
      onHeard: hear,
      onProblem: (problem) => {
        stopEars = null;
        update({ problem, noMic: true, phase: 'waiting' });
      },
    });
  };
  const closeVoice = () => {
    stopVoice?.();
    stopVoice = null;
  };
  /** Back to the person's turn. */
  const yieldTurn = () => {
    openEars();
    update({ phase: stopEars ? 'listening' : 'waiting' });
  };

  const interrupt = () => {
    if (!stopVoice) return;
    closeVoice();
    yieldTurn();
  };

  const say = (text: string) => {
    closeVoice();
    update({ reply: text });
    if (ended || !text || !deps.voice || state.noMic) return yieldTurn();
    // It must not hear its own voice.
    closeEars();
    update({ phase: 'speaking', live: '' });
    stopVoice = deps.voice.say(text, { onEnd: interrupt, onTalk: interrupt });
  };

  const remember = (user: string, assistant: string) => {
    history = [
      ...history,
      { role: 'user' as const, text: user },
      { role: 'assistant' as const, text: assistant },
    ].slice(-HISTORY_LENGTH);
  };

  /** Adds how to answer when a question is on screen. */
  const withQuestion = (text: string): string => {
    const question = deps.questions.open();
    if (!question) return text;
    const how = question.needsText ? 'Tell me what to write.' : HOW_TO_ANSWER;
    return [text, question.title, how].filter(Boolean).join(' ');
  };

  const answerQuestion = (text: string) => {
    const { questions } = deps;
    const answer = matchAnswer(text);
    if (answer === 'no') {
      questions.cancel();
      return say('Cancelled.');
    }
    if (answer === 'yes') return say(questions.confirm() ? 'Confirmed.' : withQuestion(''));
    // A note goes into the record, so it is only written when the person says it is one.
    const wants = questions.open()?.wants;
    const words = answer === 'unclear' ? '' : wants === 'an answer' ? text : matchNote(text);
    if (words && wants !== 'nothing') {
      questions.type(words);
      return say(`I wrote: ${words}. ${HOW_TO_ANSWER}`);
    }
    say(withQuestion(''));
  };

  const follow = async (reply: CallReply, offered: Set<string>, signal: AbortSignal) => {
    if (reply.boxId) {
      const box = deps.actions().find((action) => action.boxId === reply.boxId);
      box?.run();
      await deps.settled();
      if (signal.aborted) return;
    }
    const action = offered.has(reply.commandId)
      ? deps.actions().find(({ id }) => id === reply.commandId)
      : undefined;
    if (action?.askFirst) {
      void deps.questions.ask(action.askFirst).then((yes) => yes && action.run());
    } else action?.run();
    say(withQuestion(reply.say));
  };

  const askAi = async (text: string) => {
    const controller = new AbortController();
    const { signal } = controller;
    thinking = controller;
    update({ phase: 'thinking' });
    const commands = deps
      .actions()
      .filter((action) => !action.boxId)
      .map(({ id, title }) => ({ id, title }));
    try {
      const reply = await deps.ask({ ...deps.about(), text, history, commands }, signal);
      if (signal.aborted) return;
      remember(text, reply.say);
      await follow(reply, new Set(commands.map(({ id }) => id)), signal);
    } catch (error) {
      if (signal.aborted) return;
      update({ problem: error instanceof Error ? error.message : String(error) });
      say('That did not work.');
    }
  };

  function hear(spoken: string): void {
    const text = spoken.trim();
    if (ended || !text) return;
    thinking?.abort();
    closeVoice();
    update({ heard: text, live: '', problem: '', reply: '' });
    if (deps.questions.open()) return answerQuestion(text);
    if (isStop(text)) return yieldTurn();
    const match = matchLocal(text, deps.actions());
    if (!match) return void askAi(text);
    const { action, said } = match;
    const answer = action.run(said);
    remember(text, `Done: ${action.title}`);
    say(deps.questions.open() ? withQuestion('') : (answer ?? done(action)));
  }

  yieldTurn();

  return {
    hear,
    announce: (text) => {
      if (state.phase !== 'thinking') say(text);
    },
    interrupt,
    toggleMute: () => {
      // After a failure the same button tries the microphone again.
      const muted = !state.muted && !state.noMic;
      update({ muted, noMic: false, live: '', problem: '' });
      if (state.muted) closeEars();
      if (state.phase === 'listening' || state.phase === 'waiting') yieldTurn();
    },
    end: () => {
      ended = true;
      thinking?.abort();
      closeVoice();
      closeEars();
    },
  };
}
