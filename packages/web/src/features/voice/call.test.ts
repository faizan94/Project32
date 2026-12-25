import { PRODUCT, type StreamEvent } from '@p32/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '../../plugins/types.ts';
import {
  type CallDeps,
  type CallState,
  createCall,
  type Ears,
  SLOW_AFTER,
  SPEAK_STATUS_AFTER,
  startState,
  type Voice,
} from './call.ts';

/** An answer that comes in one go. */
async function* reply({ say = 'Sure.', commandId = '', boxId = '' }): AsyncGenerator<StreamEvent> {
  await Promise.resolve();
  if (say) yield { type: 'text', text: say };
  yield { type: 'action', commandId, boxId };
  yield { type: 'done' };
}
async function* fail(message: string): AsyncGenerator<StreamEvent> {
  await Promise.reject(new Error(message));
  yield { type: 'done' };
}
/** An answer the test sends piece by piece. */
function stream() {
  const ready: StreamEvent[] = [];
  let wake = () => {};
  async function* events(): AsyncGenerator<StreamEvent> {
    for (;;) {
      const event = ready.shift();
      if (event) {
        yield event;
        if (event.type === 'done') return;
      } else await new Promise<void>((resolve) => (wake = resolve));
    }
  }
  const send = async (...sent: StreamEvent[]) => {
    ready.push(...sent);
    wake();
    await flush();
  };
  return { events: events(), send, text: (text: string) => send({ type: 'text', text }) };
}
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup({ typed = false, openMic = true, voiceOn = true } = {}) {
  let state: CallState = startState;
  let ears: Parameters<Ears['start']>[0] | null = null;
  let voice: Parameters<Voice['say']>[1] | null = null;
  let talk: (() => void) | null = null;
  const spoken: string[] = [];
  const finish = vi.fn();
  let question: {
    title: string;
    text: string;
    needs: boolean;
    done: (yes: boolean) => void;
  } | null = null;
  const answer = (yes: boolean) => {
    const asked = question;
    question = null;
    asked?.done(yes);
  };
  const ran: string[] = [];
  const openQuestion = (title: string, needs: boolean, done: (yes: boolean) => void) => {
    question = { title, text: '', needs, done };
  };
  const run = (id: string) => (said?: string) => void ran.push(said ? `${id}: ${said}` : id);
  const actions: Action[] = [
    { id: 'zoom-out', title: 'Zoom out', group: '', run: run('zoom-out') },
    {
      id: 'ok',
      title: 'OK auth',
      group: '',
      phrases: ['mark this ok'],
      strict: true,
      askFirst: 'Mark auth as OK?',
      run: run('ok'),
    },
    { id: 'left', title: 'What is left?', group: '', run: () => 'Two files are open.' },
    {
      id: 'approve',
      title: 'Approve review',
      group: '',
      danger: true,
      run: () => openQuestion('Approve?', false, (yes) => yes && ran.push('approved')),
    },
    {
      id: 'reject',
      title: 'Reject review',
      group: '',
      danger: true,
      run: () => openQuestion('Reject?', true, (yes) => yes && ran.push('rejected')),
    },
    {
      id: 'hang-up',
      title: 'End the talk',
      group: '',
      phrases: ['stop talking'],
      run: run('hang-up'),
    },
    { id: 'go-auth', title: 'auth', group: '', boxId: 'auth', run: run('go-auth') },
  ];
  const ask = vi.fn<CallDeps['ask']>(() => reply({}));
  const deps: CallDeps = {
    ears: typed
      ? null
      : {
          start: (on) => {
            ears = on;
            return { finish, stop: () => (ears = null) };
          },
        },
    voice: typed
      ? null
      : {
          say: (text, on) => {
            spoken.push(on.soft ? `(${text})` : text);
            voice = on;
            return () => (voice = null);
          },
        },
    watchTalk: (onTalk) => {
      talk = onTalk;
      return () => (talk = null);
    },
    questions: {
      open: () =>
        question && {
          title: question.title,
          needsText: question.needs && !question.text,
          text: question.text,
        },
      type: (text) => {
        if (question) question.text = text;
      },
      confirm: () => {
        if (!question || (question.needs && !question.text)) return false;
        answer(true);
        return true;
      },
      cancel: () => answer(false),
      ask: (title) => new Promise((resolve) => openQuestion(title, false, resolve)),
    },
    actions: () => actions,
    about: () => ({ boxId: 'auth' }),
    ask,
    settled: () => Promise.resolve(),
    onChange: (next) => (state = next),
  };
  const call = createCall(deps);
  if (voiceOn) call.setOpenMic(openMic);
  return {
    call,
    ask,
    ran,
    actions,
    state: () => state,
    ears: () => ears,
    voice: () => voice,
    talk: () => talk?.(),
    spoken,
    finish,
    typed: () => question?.text,
    openQuestion,
  };
}

describe('a call', () => {
  it('runs a known command at once, without the AI', () => {
    const { call, ask, ran, state } = setup();
    call.hear('zoom out');
    expect(ran).toEqual(['zoom-out']);
    expect(ask).not.toHaveBeenCalled();
    expect(state().reply).toBe('Zoom out.');
  });

  it('does not listen while it speaks, and listens again after', () => {
    const { call, state, ears, voice } = setup();
    expect(state().phase).toBe('listening');
    call.hear('zoom out');
    expect(state().phase).toBe('answering');
    expect(ears()).toBeNull();
    voice()?.onEnd();
    expect(state().phase).toBe('listening');
    expect(ears()).not.toBeNull();
  });

  it('stops speaking when the person talks or presses a key', () => {
    const { call, state, voice, talk } = setup();
    call.hear('zoom out');
    talk();
    expect(voice()).toBeNull();
    expect(state().phase).toBe('listening');
    call.hear('zoom out');
    call.interrupt();
    expect(state().phase).toBe('listening');
  });

  it('asks the AI for the rest, with the open box and the commands but not every box', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockReturnValueOnce(reply({ say: 'Here it is.', boxId: 'auth', commandId: 'zoom-out' }));
    call.hear('where do people log in');
    expect(state().phase).toBe('thinking');
    await flush();
    const [request] = ask.mock.calls[0] ?? [];
    expect(request).toMatchObject({ boxId: 'auth', history: [] });
    expect(request?.commands.map(({ id }) => id)).toEqual([
      'zoom-out',
      'ok',
      'left',
      'approve',
      'reject',
      'hang-up',
    ]);
    expect(ran).toEqual(['go-auth', 'zoom-out']);
    expect(state().reply).toBe('Here it is.');
  });

  it('drops an answer when the person already said something else', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockReturnValueOnce(reply({ say: 'Too late.', boxId: 'auth' }));
    call.hear('where do people log in');
    call.hear('zoom out');
    await flush();
    expect(ran).toEqual(['zoom-out']);
    expect(state().reply).toBe('Zoom out.');
  });

  it.each([
    'yes, confirm',
    'Yes confirm.',
    'yes, I confirm',
    'Yes, confirm it',
    'yes yes confirm',
    'Yes, please confirm!',
    'YES, CONFIRM THIS',
  ])('takes "%s" as a yes', (line) => {
    const { call, ran, ask } = setup();
    call.hear('approve review');
    call.hear(line);
    expect(ran).toEqual(['approved']);
    expect(ask).not.toHaveBeenCalled();
  });

  it.each([
    ...['no', 'No, cancel', 'cancel', 'stop', 'nope', 'never mind', 'no thanks', 'cancel that'],
    ...["don't", 'do not', 'yes', 'yeah', 'yep', 'ok', 'okay', 'sure', 'confirm', 'approve'],
    ...['do it', 'go ahead', 'yes please', 'yes ok', 'yes, confirm?', 'yes, but later'],
    ...['yes confirm the price is wrong', 'no, do not confirm', 'can I confirm', 'confirm yes'],
    ...['show me the overview', 'what is risky here?', 'zoom out', 'open auth', 'what is left?'],
    ...['add a note: tax comes later', 'why', 'is it safe to confirm'],
  ])('cancels on "%s"', (line) => {
    const { call, ran, openQuestion } = setup();
    const answers: boolean[] = [];
    openQuestion('Approve?', false, (yes) => answers.push(yes));
    call.hear(line);
    expect(answers).toEqual([false]);
    expect(ran).not.toContain('approved');
  });

  it('handles the line that cancelled as a normal turn, but not a bare yes or no', () => {
    const { call, ran, ask, state, openQuestion } = setup();
    const pending = () => openQuestion('Approve?', false, () => undefined);
    pending();
    call.hear('zoom out');
    expect(ran).toEqual(['zoom-out']);
    pending();
    call.hear('no, cancel');
    expect(state().reply).toBe('Cancelled.');
    pending();
    call.hear('yes');
    expect(state().reply).toContain('Only "yes, confirm"');
    expect(ask).not.toHaveBeenCalled();
    pending();
    call.hear('what is risky here?');
    expect(ask).toHaveBeenCalledOnce();
  });

  it('never closes a review on the word of the AI', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockReturnValueOnce(reply({ say: 'yes, confirm', commandId: 'approve' }));
    call.hear('I think we are done here');
    await flush();
    expect(ran).toEqual([]);
    expect(state().reply).toContain('Approve?');
    call.hear('cancel');
    expect(ran).toEqual([]);
  });

  it('asks before a verdict the AI picked', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockReturnValueOnce(reply({ commandId: 'ok' }));
    call.hear('fine by me');
    await flush();
    expect(ran).toEqual([]);
    expect(state().reply).toContain('Mark auth as OK?');
    call.hear('yes confirm');
    await flush();
    expect(ran).toEqual(['ok']);
  });

  it('takes the text a question needs from the voice', () => {
    const { call, ran } = setup();
    call.hear('reject review');
    call.hear('yes confirm');
    expect(ran).toEqual([]);
    call.hear('the prices are wrong');
    call.hear('yes confirm');
    expect(ran).toEqual(['rejected']);
  });

  it('ignores a command that was not offered', async () => {
    const { call, ask, ran } = setup();
    ask.mockReturnValueOnce(reply({ commandId: 'go-auth' }));
    call.hear('do something');
    await flush();
    expect(ran).toEqual([]);
  });

  it('asks before a verdict it understood by itself', async () => {
    const { call, ask, ran, state } = setup();
    call.hear('mark this ok');
    expect(ran).toEqual([]);
    expect(state().reply).toContain('Mark auth as OK?');
    call.hear('yes');
    await flush();
    expect(ran).toEqual([]);
    call.hear('mark this ok');
    call.hear('yes, confirm');
    await flush();
    expect(ran).toEqual(['ok']);
    expect(ask).not.toHaveBeenCalled();
  });

  it('only speaks when the person opened a question before the answer came', async () => {
    const { call, ask, ran, state, openQuestion, typed } = setup();
    ask.mockReturnValueOnce(reply({ say: 'Fine.', commandId: 'ok', boxId: 'auth' }));
    call.hear('looks good to me');
    openQuestion('What is your concern?', true, () => undefined);
    await flush();
    expect(ran).toEqual([]);
    expect(typed()).toBe('');
    expect(state().reply).toBe('Fine. What is your concern? Tell me what to write.');
  });

  it('adds what a command has to say to the words of the AI', async () => {
    const { call, ask, state } = setup();
    ask.mockReturnValueOnce(reply({ say: 'Let me check.', commandId: 'left' }));
    call.hear('are we finished');
    await flush();
    expect(state().reply).toBe('Let me check. Two files are open.');
  });

  it('remembers a question the person talked over', async () => {
    const { call, ask } = setup();
    ask.mockReturnValueOnce(stream().events);
    call.hear('what does the tax part do');
    call.hear('and is it risky');
    await flush();
    const history = ask.mock.calls[1]?.[0].history ?? [];
    expect(history.map(({ role }) => role)).toEqual(['user', 'assistant']);
    expect(history[0]?.text).toBe('what does the tax part do');
  });

  it('never sends more text than the server takes', async () => {
    const { call, ask } = setup();
    ask.mockReturnValueOnce(reply({ say: 'y'.repeat(2500) }));
    call.hear('x'.repeat(2500));
    await flush();
    call.hear('and now');
    await flush();
    const texts = ask.mock.calls.flatMap(([request]) => [
      request.text,
      ...request.history.map(({ text }) => text),
    ]);
    expect(Math.max(...texts.map((text) => text.length))).toBe(2000);
  });

  it('says why the AI failed', async () => {
    const { call, ask, state } = setup();
    ask.mockReturnValueOnce(fail('No AI here'));
    call.hear('what is this');
    await flush();
    expect(state()).toMatchObject({ problem: 'No AI here', reply: 'That did not work.' });
    call.hear('zoom out');
    expect(state()).toMatchObject({ problem: '', reply: 'Zoom out.' });
  });

  it('stays deaf with the microphone closed and when it fails', () => {
    const { call, state, ears } = setup();
    call.setOpenMic(false);
    expect(ears()).toBeNull();
    call.setOpenMic(true);
    expect(state().phase).toBe('listening');
    ears()?.onProblem('No microphone found.');
    expect(state()).toMatchObject({
      noMic: true,
      phase: 'waiting',
      problem: 'No microphone found.',
    });
  });

  it('works by typing when the browser cannot listen or speak', () => {
    const { call, state, ran } = setup({ typed: true, voiceOn: false });
    call.hear('open auth');
    expect(ran).toEqual(['go-auth']);
    expect(state()).toMatchObject({ phase: 'waiting', reply: 'Here is auth.' });
  });

  it('does not listen or speak until the person asks for the voice', async () => {
    const { call, ask, state, ears, spoken } = setup({ voiceOn: false });
    ask.mockReturnValueOnce(reply({ say: 'It is new.' }));
    call.hear('what is this');
    await flush();
    call.announce('Saving failed.');
    expect(ears()).toBeNull();
    expect(spoken).toEqual([]);
    expect(state()).toMatchObject({ reply: 'It is new.', byAi: true });
    call.setOpenMic(true);
    expect(ears()).not.toBeNull();
  });

  it('marks only the words of the AI as such', async () => {
    const { call, state } = setup();
    call.hear('what is this');
    await flush();
    expect(state()).toMatchObject({ reply: 'Sure.', byAi: true });
    call.hear('zoom out');
    expect(state()).toMatchObject({ reply: 'Zoom out.', byAi: false });
  });

  it('says so when the AI no longer knows the start of the talk', async () => {
    const { call, ask, state } = setup();
    for (let i = 0; i < 5; i += 1) {
      call.hear(`what is part ${i}`);
      await flush();
      expect(state().note).toBe('');
    }
    call.hear('and the first one');
    await flush();
    expect(state().note).toContain('last 4 things');
    expect(ask.mock.calls.at(-1)?.[0].history).toHaveLength(8);
  });

  it('says so when the AI did not get every command', async () => {
    const { call, state, actions } = setup();
    for (let i = 0; i < 200; i += 1)
      actions.push({ id: `c${i}`, title: `Command ${i}`, group: '', run: () => undefined });
    call.hear('what is this');
    await flush();
    expect(state().note).toContain('does not know every command');
  });

  it('never leaves "opening it" uncorrected when nothing opens', async () => {
    const { call, ask, state } = setup();
    ask.mockReturnValueOnce(reply({ say: 'Opening that file now.', boxId: 'gone' }));
    call.hear('show me that file');
    await flush();
    expect(state().reply).toBe(
      'Opening that file now. Nothing was opened here. You can find it in the Map.',
    );
  });

  it('does nothing after hanging up', async () => {
    const { call, ask, ran, ears } = setup();
    ask.mockReturnValueOnce(reply({ commandId: 'zoom-out' }));
    call.hear('make it smaller somehow');
    call.end();
    await flush();
    call.hear('zoom out');
    expect(ran).toEqual([]);
    expect(ears()).toBeNull();
  });
});

describe('an answer that streams', () => {
  it('shows a true status at once, and says it only when the words are late', async () => {
    const { call, ask, state, spoken } = setup();
    const answer = stream();
    ask.mockReturnValueOnce(answer.events);
    call.hear('is this risky');
    expect(state()).toMatchObject({ phase: 'thinking', status: 'Looking at auth' });
    await vi.advanceTimersByTimeAsync(SPEAK_STATUS_AFTER - 1);
    expect(spoken).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(spoken).toEqual(['(Looking at auth)']);
  });

  it('does not say the status when the words come in time', async () => {
    const { call, ask, spoken } = setup();
    const answer = stream();
    ask.mockReturnValueOnce(answer.events);
    call.hear('is this risky');
    await answer.text('It is ');
    await vi.advanceTimersByTimeAsync(SLOW_AFTER);
    expect(spoken).toEqual([]);
  });

  it('shows words as they come and speaks each sentence in turn, before the end', async () => {
    const { call, ask, state, spoken, voice } = setup();
    const answer = stream();
    ask.mockReturnValueOnce(answer.events);
    call.hear('is this risky');
    await answer.text('It is safe. The tax');
    expect(state().reply).toBe('It is safe. The tax');
    expect(spoken).toEqual(['It is safe.']);
    await answer.text(' part is new. ');
    expect(spoken).toEqual(['It is safe.']);
    voice()?.onEnd();
    expect(spoken).toEqual(['It is safe.', 'The tax part is new.']);
  });

  it('acts only after the words', async () => {
    const { call, ask, ran } = setup();
    const answer = stream();
    ask.mockReturnValueOnce(answer.events);
    call.hear('where do people log in');
    await answer.text('In auth.');
    await answer.send({ type: 'action', commandId: '', boxId: 'auth' });
    expect(ran).toEqual([]);
    await answer.send({ type: 'done' });
    expect(ran).toEqual(['go-auth']);
  });

  it('stops the voice and the request when the person cuts in, and keeps the turn', async () => {
    const { call, ask, ran, state, voice, talk } = setup();
    const answer = stream();
    ask.mockReturnValueOnce(answer.events);
    call.hear('is this risky');
    await answer.text('It is safe. The tax');
    talk();
    expect(voice()).toBeNull();
    expect(ask.mock.calls[0]?.[1].aborted).toBe(true);
    expect(state().phase).toBe('listening');
    await answer.send({ type: 'action', commandId: '', boxId: 'auth' }, { type: 'done' });
    expect(ran).toEqual([]);
    call.hear('and the price');
    expect(ask.mock.calls[1]?.[0].history).toEqual([
      { role: 'user', text: 'is this risky' },
      { role: 'assistant', text: 'It is safe. The tax (this answer was not finished)' },
    ]);
  });

  it('is silent after "stop talking", and ends the talk when it was silent already', async () => {
    const { call, ask, ran } = setup();
    ask.mockReturnValueOnce(stream().events);
    call.hear('is this risky');
    call.hear('stop talking');
    expect(ask.mock.calls[0]?.[1].aborted).toBe(true);
    expect(ran).toEqual([]);
    call.hear('stop talking');
    await vi.advanceTimersByTimeAsync(0);
    expect(ran).toEqual(['hang-up']);
  });

  it('answers a greeting without the AI', () => {
    const { call, ask, state } = setup();
    call.hear(`Hey ${PRODUCT.name}`);
    expect(ask).not.toHaveBeenCalled();
    expect(state().reply).toBe('Go ahead.');
  });

  it('says that it is slow and can be cancelled', async () => {
    const { call, ask, state, spoken, voice } = setup();
    ask.mockReturnValueOnce(stream().events);
    call.hear('is this risky');
    await vi.advanceTimersByTimeAsync(SPEAK_STATUS_AFTER);
    voice()?.onEnd();
    await vi.advanceTimersByTimeAsync(SLOW_AFTER);
    expect(state().status).toBe('Still thinking');
    expect(spoken.at(-1)).toBe('(Still thinking)');
    call.interrupt();
    expect(ask.mock.calls[0]?.[1].aborted).toBe(true);
    expect(state()).toMatchObject({ phase: 'listening', status: '' });
  });

  it('keeps the words that came before a failure', async () => {
    const { call, ask, state } = setup();
    const answer = stream();
    ask.mockReturnValueOnce(answer.events);
    call.hear('is this risky');
    await answer.text('It is ');
    await answer.send({ type: 'error', message: 'The AI stopped.' });
    expect(state()).toMatchObject({ reply: 'It is ', problem: 'The AI stopped.' });
  });

  it('marks the commands that close a review as dangerous', async () => {
    const { call, ask } = setup();
    call.hear('is this risky');
    await flush();
    const commands = ask.mock.calls[0]?.[0].commands ?? [];
    expect(commands.filter(({ danger }) => danger).map(({ id }) => id)).toEqual([
      'approve',
      'reject',
    ]);
  });
});

describe('hold to talk', () => {
  it('listens only while the button is down, and sends all of it as one turn', () => {
    const { call, state, ears, ran, finish } = setup({ openMic: false });
    expect(state().phase).toBe('waiting');
    expect(ears()).toBeNull();
    call.hold();
    expect(state().phase).toBe('listening');
    ears()?.onHeard('zoom');
    ears()?.onLive('out');
    expect(ran).toEqual([]);
    call.release();
    expect(finish).toHaveBeenCalledOnce();
    ears()?.onHeard('out');
    ears()?.onEnd();
    expect(ran).toEqual(['zoom-out']);
    expect(ears()).toBeNull();
  });

  it('does not wait for a browser that never says it is done', async () => {
    const { call, ears, ran } = setup({ openMic: false });
    call.hold();
    ears()?.onLive('zoom out');
    call.release();
    await vi.advanceTimersByTimeAsync(2000);
    expect(ran).toEqual(['zoom-out']);
  });

  it('cuts an answer off', async () => {
    const { call, ask, state, voice } = setup({ openMic: false });
    const answer = stream();
    ask.mockReturnValueOnce(answer.events);
    call.hear('is this risky');
    await answer.text('It is safe. The');
    call.hold();
    expect(voice()).toBeNull();
    expect(ask.mock.calls[0]?.[1].aborted).toBe(true);
    call.release();
    await vi.advanceTimersByTimeAsync(2000);
    expect(state().phase).toBe('waiting');
  });

  it('leaves the open microphone as it was', () => {
    const { call, ears, ran } = setup();
    call.hold();
    call.release();
    ears()?.onEnd();
    ears()?.onHeard('zoom out');
    expect(ran).toEqual(['zoom-out']);
  });
});
