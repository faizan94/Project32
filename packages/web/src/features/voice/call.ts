import type { CallRequest, StreamEvent } from '@p32/core';
import type { Action } from '../../plugins/types.ts';
import { isGreeting, isStop, matchAnswer, matchLocal } from './match.ts';
import { createSentences } from './sentences.ts';

// The turns of a call. It knows nothing about the browser, so tests can run it with fakes.

/** waiting: the microphone is off. Typing works, and so does holding the button to talk. */
export type Phase = 'waiting' | 'listening' | 'thinking' | 'answering';

export interface CallState {
  phase: Phase;
  /** What it is doing for this turn, in a few true words. */
  status: string;
  /** Words as they come in, not final yet. */
  live: string;
  heard: string;
  reply: string;
  /** The AI wrote the reply. Otherwise the app itself answered. */
  byAi: boolean;
  /** What the AI was not told for this answer, or ''. */
  note: string;
  /** Why something did not work. */
  problem: string;
  /** Listens all the time. Otherwise only while the person holds the button. */
  openMic: boolean;
  /** The person holds the button now. */
  held: boolean;
  /** Nobody asked for the microphone, or it does not work. Then by typing, without a voice. */
  noMic: boolean;
}

export const startState: CallState = {
  phase: 'waiting',
  status: '',
  live: '',
  heard: '',
  reply: '',
  byAi: false,
  note: '',
  problem: '',
  openMic: false,
  held: false,
  noMic: true,
};

export interface Listening {
  /** No more talking. The last words still come, then onEnd. */
  finish: () => void;
  /** Stops at once. Nothing comes after it. */
  stop: () => void;
}

export interface Ears {
  start: (on: {
    onLive: (text: string) => void;
    onHeard: (text: string) => void;
    onProblem: (text: string) => void;
    onEnd: () => void;
  }) => Listening;
}

export interface Voice {
  /** Returns a function that stops it. soft: less loud, for a short sign of life. */
  say: (text: string, options: { soft: boolean; onEnd: () => void }) => () => void;
}

/** The normal confirm dialog of the app. */
export interface Questions {
  open: () => {
    title: string;
    /** A required text is still missing. */
    needsText: boolean;
    /** What is written in it now. */
    text: string;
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
  /** Tells when the person talks while the voice is on. Returns a function that stops it. */
  watchTalk: (onTalk: () => void) => () => void;
  questions: Questions;
  /** Everything that can be done right now. */
  actions: () => Action[];
  /** The open box, the review and its open point. */
  about: () => Pick<CallRequest, 'boxId' | 'reviewId' | 'pointId'>;
  ask: (request: CallRequest, signal: AbortSignal) => AsyncIterable<StreamEvent>;
  /** Waits until the commands fit the step that was just made. */
  settled: () => Promise<void>;
  onChange: (state: CallState) => void;
}

export interface Call {
  hear: (text: string) => void;
  /** Speaks about something that happened outside the conversation, such as an error. */
  announce: (text: string) => void;
  /** Stops the voice, and the answer that is on its way. */
  interrupt: () => void;
  /** Turns the voice on, with the microphone open or only while the button is held. */
  setOpenMic: (openMic: boolean) => void;
  /** Listens until release. Everything said in between is one turn. */
  hold: () => void;
  release: () => void;
  end: () => void;
}

/** The server passes no more lines on to the AI. */
const HISTORY_LENGTH = 8;
/** The server takes no longer text and no more commands than this. */
export const MAX_TEXT = 2000;
const MAX_COMMANDS = 200;
/** A faster answer needs no sign of life before it. */
export const SPEAK_STATUS_AFTER = 1200;
export const SLOW_AFTER = 8000;
/** Some browsers never say that they are done listening. */
const LAST_WORDS_WAIT = 1500;
const FORGETS = `The AI only remembers the last ${HISTORY_LENGTH / 2} things you asked here.`;
const MORE_COMMANDS = 'The AI does not know every command. Search has them all.';
const CUT = ' (cut)';
const CUT_OFF = '(this answer was not finished)';
const HOW_TO_ANSWER = 'Say "yes, confirm", or anything else to cancel.';
const ALMOST = 'Cancelled. Only "yes, confirm" or a click counts as a yes.';
const DID_NOT_GET_IT = 'I did not get that. Can you say it again?';
const GREETING = 'Go ahead.';
const NOT_OPENED = 'Nothing was opened here. You can find it in the Map.';
const FAILED = 'That did not work.';

const done = ({ boxId, title }: Action): string => (boxId ? `Here is ${title}.` : `${title}.`);
const short = (text: string): string =>
  text.length <= MAX_TEXT ? text : text.slice(0, MAX_TEXT - CUT.length) + CUT;
const joined = (...parts: string[]): string => parts.filter(Boolean).join(' ');

/** A question to the AI that is not fully answered yet. */
interface Turn {
  controller: AbortController;
  text: string;
  /** The answer so far. */
  words: string;
  timers: ReturnType<typeof setTimeout>[];
}

export function createCall(deps: CallDeps): Call {
  let state = startState;
  let history: CallRequest['history'] = [];
  /** Everything asked in this call, also what the AI no longer gets. */
  let asked = 0;
  let ended = false;
  let turn: Turn | null = null;
  let listening: Listening | null = null;
  let stopVoice: (() => void) | null = null;
  let stopWatching: (() => void) | null = null;
  /** Sentences still to say. */
  let queue: { text: string; soft: boolean }[] = [];
  /** What was said while the button is held. */
  let parts: string[] = [];
  /** From pressing the button until the last words are in. */
  let holding = false;
  /** The person cut an answer off, and no line came after that yet. */
  let cutOff = false;
  let lastWords: ReturnType<typeof setTimeout> | undefined;

  const update = (change: Partial<CallState>) => {
    if (ended) return;
    state = { ...state, ...change };
    deps.onChange(state);
  };

  const closeEars = () => {
    clearTimeout(lastWords);
    listening?.stop();
    listening = null;
  };
  const openEars = () => {
    if (ended || state.noMic || !deps.ears || listening) return;
    listening = deps.ears.start({
      onLive: (live) => {
        // Going on talking replaces the question that was on its way.
        if (turn) dropAnswer();
        update({ live: joined(...parts, live), phase: 'listening' });
      },
      onHeard: (text) => {
        if (!holding) return hear(text);
        parts.push(text.trim());
        update({ live: joined(...parts) });
      },
      onProblem: (problem) => {
        listening = null;
        holding = false;
        parts = [];
        update({ problem, noMic: true, held: false, live: '', phase: 'waiting' });
      },
      onEnd: sendHeld,
    });
  };

  /** Back to the person's turn. */
  const yieldTurn = () => {
    stopWatching?.();
    stopWatching = null;
    if (state.openMic) openEars();
    update({ phase: listening ? 'listening' : 'waiting', status: '' });
  };

  const sayNext = () => {
    stopVoice = null;
    const next = queue.shift();
    if (next && deps.voice) {
      // It must not hear its own voice.
      closeEars();
      if (state.openMic) stopWatching ??= deps.watchTalk(interrupt);
      update({ phase: next.soft ? 'thinking' : 'answering', live: '' });
      stopVoice = deps.voice.say(next.text, { soft: next.soft, onEnd: sayNext });
    } else if (!turn) yieldTurn();
  };
  const speak = (text: string, soft = false) => {
    if (ended || !text || !deps.voice || state.noMic || state.held) return;
    queue.push({ text, soft });
    if (!stopVoice) sayNext();
  };
  const closeVoice = () => {
    queue = [];
    stopVoice?.();
    stopVoice = null;
  };

  const say = (text: string) => {
    closeVoice();
    update({ reply: text, byAi: false, status: '' });
    speak(text);
    if (!stopVoice) yieldTurn();
  };

  const remember = (user: string, assistant: string) => {
    asked += 1;
    history = [
      ...history,
      { role: 'user' as const, text: short(user) },
      { role: 'assistant' as const, text: short(assistant) },
    ].slice(-HISTORY_LENGTH);
  };
  const endTurn = () => {
    turn?.timers.forEach(clearTimeout);
    turn = null;
  };
  /** Stops the voice and the request. What was asked stays known for the next question. */
  const dropAnswer = () => {
    if (turn || stopVoice) cutOff = true;
    closeVoice();
    if (!turn) return;
    turn.controller.abort();
    const room = MAX_TEXT - CUT_OFF.length - 1;
    remember(turn.text, joined(turn.words.slice(0, room), CUT_OFF));
    endTurn();
    update({ status: '' });
  };
  const interrupt = () => {
    if (!turn && !stopVoice) return;
    dropAnswer();
    yieldTurn();
  };

  /** Adds how to answer when a question is on screen. */
  const withQuestion = (text: string): string => {
    const question = deps.questions.open();
    if (!question) return text;
    const how = question.needsText ? 'Tell me what to write.' : HOW_TO_ANSWER;
    const written = question.text && `I wrote: ${question.text}.`;
    return [text, question.title, written, how].filter(Boolean).join(' ');
  };

  /** Every line but the full yes cancels. false: the line itself is still to be handled. */
  const answerQuestion = (text: string): boolean => {
    const { questions } = deps;
    const answer = matchAnswer(text);
    if (answer === 'yes') say(questions.confirm() ? 'Confirmed.' : withQuestion(''));
    else if (answer === null && questions.open()?.needsText) {
      questions.type(text);
      say(`I wrote: ${text}. ${HOW_TO_ANSWER}`);
    } else {
      questions.cancel();
      if (answer === null) return false;
      say(answer === 'no' ? 'Cancelled.' : ALMOST);
    }
    return true;
  };

  /** Runs a command, or first asks when it counts or costs money. */
  const start = (action: Action, said?: string): string | void => {
    if (!action.askFirst) return action.run(said);
    void deps.questions.ask(action.askFirst).then((yes) => yes && action.run(said));
  };

  /** Does what the answer asked for. Gives what is still to say about it. */
  const follow = async (
    { commandId, boxId }: { commandId: string; boxId: string },
    offered: Set<string>,
    { controller, words }: Turn,
  ): Promise<string> => {
    // The person opened a question meanwhile. An answer must not replace it or move the map.
    if (deps.questions.open()) return withQuestion('');
    const box = boxId ? deps.actions().find((action) => action.boxId === boxId) : undefined;
    if (box) {
      box.run();
      await deps.settled();
      if (controller.signal.aborted) return '';
      if (deps.questions.open()) return withQuestion('');
    }
    const missing = boxId && !box ? NOT_OPENED : '';
    const action = offered.has(commandId)
      ? deps.actions().find(({ id }) => id === commandId)
      : undefined;
    const answer = joined(missing, (action && start(action)) || '');
    if (words || answer) return withQuestion(answer);
    // Without words from the AI, the step is named.
    const step = action ?? box;
    if (deps.questions.open()) return withQuestion('');
    return step ? done(step) : DID_NOT_GET_IT;
  };

  /** True words for the wait: what the question is sent with. */
  const lookingAt = (): string => {
    const { boxId, reviewId } = deps.about();
    const box = boxId && deps.actions().find((action) => action.boxId === boxId);
    if (box) return `Looking at ${box.title}`;
    return reviewId ? 'Looking at the change' : 'Looking at the project';
  };

  const askAi = async (text: string) => {
    const controller = new AbortController();
    const { signal } = controller;
    const status = lookingAt();
    const current: Turn = {
      controller,
      text,
      words: '',
      timers: [
        setTimeout(() => speak(status, true), SPEAK_STATUS_AFTER),
        setTimeout(() => {
          update({ status: 'Still thinking' });
          speak('Still thinking', true);
        }, SLOW_AFTER),
      ],
    };
    turn = current;
    const known = deps.actions().filter((action) => !action.boxId && !action.notOnCall);
    const note = joined(
      asked * 2 > HISTORY_LENGTH ? FORGETS : '',
      known.length > MAX_COMMANDS ? MORE_COMMANDS : '',
    );
    update({ phase: 'thinking', status, note });
    const commands = known
      .slice(0, MAX_COMMANDS)
      .map(({ id, title, danger }) => ({ id, title, ...(danger ? { danger } : {}) }));
    const sentences = createSentences((sentence) => speak(sentence));
    let wanted = { commandId: '', boxId: '' };
    try {
      for await (const event of deps.ask({ ...deps.about(), text, history, commands }, signal)) {
        if (signal.aborted) return;
        if (event.type === 'error') throw new Error(event.message);
        if (event.type === 'action') wanted = event;
        if (event.type !== 'text') continue;
        current.timers.forEach(clearTimeout);
        current.words += event.text;
        update({ reply: current.words, byAi: true, phase: 'answering', status: '' });
        sentences.push(event.text);
      }
      if (signal.aborted) return;
      sentences.end();
      current.words = current.words.trim();
      const rest = await follow(wanted, new Set(commands.map(({ id }) => id)), current);
      if (signal.aborted) return;
      endTurn();
      const reply = joined(current.words, rest);
      remember(text, reply);
      update({ reply, byAi: current.words !== '', status: '' });
      speak(rest);
      if (!stopVoice) yieldTurn();
    } catch (error) {
      if (signal.aborted) return;
      dropAnswer();
      update({ problem: error instanceof Error ? error.message : String(error) });
      if (!current.words) return say(FAILED);
      speak(FAILED);
      if (!stopVoice) yieldTurn();
    }
  };

  function hear(spoken: string): void {
    const text = spoken.trim().slice(0, MAX_TEXT);
    if (ended || !text) return;
    dropAnswer();
    const wasCutOff = cutOff;
    cutOff = false;
    update({ heard: text, live: '', problem: '', reply: '', note: '', status: '' });
    if (deps.questions.open() && answerQuestion(text)) return;
    const match = matchLocal(text, deps.actions());
    // 'Stop talking' silences an answer. When it is quiet already, it ends the talk.
    if (isStop(text) && (wasCutOff || !match)) return yieldTurn();
    if (isGreeting(text)) return say(GREETING);
    if (!match) return void askAi(text);
    const { action, said } = match;
    const answer = start(action, said);
    const question = deps.questions.open();
    remember(text, question ? `Asked: ${question.title}` : `Done: ${action.title}`);
    say(question ? withQuestion('') : (answer ?? done(action)));
  }

  /** The button is up and the last words are in. */
  function sendHeld(): void {
    const said = state.live;
    holding = false;
    parts = [];
    closeEars();
    update({ live: '' });
    if (said) hear(said);
    else yieldTurn();
  }

  yieldTurn();

  return {
    hear,
    announce: (text) => {
      // Who types sees it on screen already. It must not replace the answer they read.
      if (!turn && !state.held && !state.noMic) say(text);
    },
    interrupt,
    setOpenMic: (openMic) => {
      // After a failure this tries the microphone again.
      update({ openMic, noMic: false, problem: '' });
      if (!openMic) {
        if (!holding) closeEars();
        stopWatching?.();
        stopWatching = null;
      }
      if (!turn && !stopVoice) yieldTurn();
    },
    hold: () => {
      if (ended || state.held || !deps.ears) return;
      dropAnswer();
      closeEars();
      parts = [];
      holding = true;
      update({ held: true, noMic: false, live: '', problem: '', phase: 'listening' });
      openEars();
    },
    release: () => {
      if (!state.held) return;
      update({ held: false });
      if (!listening) return sendHeld();
      lastWords = setTimeout(sendHeld, LAST_WORDS_WAIT);
      listening.finish();
    },
    end: () => {
      ended = true;
      turn?.controller.abort();
      endTurn();
      closeVoice();
      closeEars();
      stopWatching?.();
    },
  };
}
