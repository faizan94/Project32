import type { CallReply } from '@p32/core';
import { describe, expect, it, vi } from 'vitest';
import type { Action } from '../../plugins/types.ts';
import {
  type CallDeps,
  type CallState,
  createCall,
  type Ears,
  startState,
  type Voice,
} from './call.ts';

const reply = (change: Partial<CallReply>): CallReply => ({
  say: 'Sure.',
  commandId: '',
  boxId: '',
  ...change,
});
const flush = () => new Promise((resolve) => setTimeout(resolve));

function setup({ typed = false } = {}) {
  let state: CallState = startState;
  let ears: Parameters<Ears['start']>[0] | null = null;
  let voice: Parameters<Voice['say']>[1] | null = null;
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
    { id: 'ok', title: 'OK auth', group: '', askFirst: 'Mark auth as OK?', run: run('ok') },
    {
      id: 'approve',
      title: 'Approve review',
      group: '',
      run: () => openQuestion('Approve?', false, (yes) => yes && ran.push('approved')),
    },
    {
      id: 'reject',
      title: 'Reject review',
      group: '',
      run: () => openQuestion('Reject?', true, (yes) => yes && ran.push('rejected')),
    },
    { id: 'go-auth', title: 'auth', group: '', boxId: 'auth', run: run('go-auth') },
  ];
  const ask = vi.fn<CallDeps['ask']>(() => Promise.resolve(reply({})));
  const call = createCall({
    ears: typed
      ? null
      : {
          start: (on) => {
            ears = on;
            return () => (ears = null);
          },
        },
    voice: typed
      ? null
      : {
          say: (_text, on) => {
            voice = on;
            return () => (voice = null);
          },
        },
    questions: {
      open: () =>
        question && {
          title: question.title,
          wants: question.needs ? 'an answer' : 'a note',
          needsText: question.needs && !question.text,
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
  });
  return {
    call,
    ask,
    ran,
    state: () => state,
    ears: () => ears,
    voice: () => voice,
    typed: () => question?.text,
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
    expect(state().phase).toBe('speaking');
    expect(ears()).toBeNull();
    voice()?.onEnd();
    expect(state().phase).toBe('listening');
    expect(ears()).not.toBeNull();
  });

  it('stops speaking when the person talks or presses a key', () => {
    const { call, state, voice } = setup();
    call.hear('zoom out');
    voice()?.onTalk();
    expect(voice()).toBeNull();
    expect(state().phase).toBe('listening');
    call.hear('zoom out');
    call.interrupt();
    expect(state().phase).toBe('listening');
  });

  it('asks the AI for the rest, with the open box and the commands but not every box', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockResolvedValueOnce(reply({ say: 'Here it is.', boxId: 'auth', commandId: 'zoom-out' }));
    call.hear('where do people log in');
    expect(state().phase).toBe('thinking');
    await flush();
    const [request] = ask.mock.calls[0] ?? [];
    expect(request).toMatchObject({ boxId: 'auth', history: [] });
    expect(request?.commands.map(({ id }) => id)).toEqual(['zoom-out', 'ok', 'approve', 'reject']);
    expect(ran).toEqual(['go-auth', 'zoom-out']);
    expect(state().reply).toBe('Here it is.');
  });

  it('drops an answer when the person already said something else', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockResolvedValueOnce(reply({ say: 'Too late.', boxId: 'auth' }));
    call.hear('where do people log in');
    call.hear('zoom out');
    await flush();
    expect(ran).toEqual(['zoom-out']);
    expect(state().reply).toBe('Zoom out.');
  });

  it('approves only after a clear yes', () => {
    const { call, ran, ask } = setup();
    call.hear('approve review');
    call.hear('yes');
    expect(ran).toEqual([]);
    call.hear('yes, confirm');
    expect(ran).toEqual(['approved']);
    expect(ask).not.toHaveBeenCalled();
  });

  it('writes a note only when told to, and never a half yes', () => {
    const { call, typed } = setup();
    call.hear('approve review');
    call.hear('yes');
    call.hear('mark this ok');
    expect(typed()).toBe('');
    call.hear('Add a note: Tax comes later');
    expect(typed()).toBe('Tax comes later');
  });

  it('never closes a review on the word of the AI', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockResolvedValueOnce(reply({ say: 'yes, confirm', commandId: 'approve' }));
    call.hear('I think we are done here');
    await flush();
    expect(ran).toEqual([]);
    expect(state().reply).toContain('Approve?');
    call.hear('cancel');
    expect(ran).toEqual([]);
  });

  it('asks before a verdict the AI picked', async () => {
    const { call, ask, ran, state } = setup();
    ask.mockResolvedValueOnce(reply({ commandId: 'ok' }));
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
    ask.mockResolvedValueOnce(reply({ commandId: 'go-auth' }));
    call.hear('do something');
    await flush();
    expect(ran).toEqual([]);
  });

  it('says why the AI failed', async () => {
    const { call, ask, state } = setup();
    ask.mockRejectedValueOnce(new Error('No AI here'));
    call.hear('what is this');
    await flush();
    expect(state().problem).toBe('No AI here');
  });

  it('stays deaf while muted and when the microphone fails', () => {
    const { call, state, ears } = setup();
    call.toggleMute();
    expect(ears()).toBeNull();
    call.toggleMute();
    expect(state().phase).toBe('listening');
    ears()?.onProblem('No microphone found.');
    expect(state()).toMatchObject({
      noMic: true,
      phase: 'waiting',
      problem: 'No microphone found.',
    });
  });

  it('works by typing when the browser cannot listen or speak', () => {
    const { call, state, ran } = setup({ typed: true });
    call.hear('open auth');
    expect(ran).toEqual(['go-auth']);
    expect(state()).toMatchObject({ phase: 'waiting', reply: 'Here is auth.' });
  });

  it('does nothing after hanging up', async () => {
    const { call, ask, ran, ears } = setup();
    ask.mockResolvedValueOnce(reply({ commandId: 'zoom-out' }));
    call.hear('make it smaller somehow');
    call.end();
    await flush();
    call.hear('zoom out');
    expect(ran).toEqual([]);
    expect(ears()).toBeNull();
  });
});
