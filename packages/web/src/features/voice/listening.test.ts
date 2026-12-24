import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { canListenHere, createEars, type RecognitionClass } from './recognition.ts';
import { createTalkDetector } from './talk.ts';

type Recognition = InstanceType<RecognitionClass>;

const made: FakeRecognition[] = [];
class FakeRecognition implements Recognition {
  lang = '';
  interimResults = false;
  continuous = false;
  onresult: Recognition['onresult'] = null;
  onerror: Recognition['onerror'] = null;
  onend: Recognition['onend'] = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    made.push(this);
  }
}
const said = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal });

function listen() {
  const on = { onLive: vi.fn(), onHeard: vi.fn(), onProblem: vi.fn(), onEnd: vi.fn() };
  const { stop, finish } = createEars(FakeRecognition).start(on);
  const recognition = made.at(-1);
  if (!recognition) throw new Error('Nothing was started');
  return { ...on, stop, finish, recognition };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('tells words that still change from finished ones', () => {
  const { recognition, onLive, onHeard } = listen();
  recognition.onresult?.({ resultIndex: 0, results: [said('open bill', false)] });
  expect(onLive).toHaveBeenCalledWith('open bill');
  recognition.onresult?.({
    resultIndex: 1,
    results: [said('old', true), said('open billing', true)],
  });
  expect(onHeard.mock.calls).toEqual([['open billing']]);
});

it('starts again when the browser stops, until it is told to stop', () => {
  const { recognition, stop } = listen();
  recognition.onend?.();
  vi.runAllTimers();
  expect(recognition.start).toHaveBeenCalledTimes(2);
  stop();
  recognition.onend?.();
  vi.runAllTimers();
  expect(recognition.start).toHaveBeenCalledTimes(2);
});

it('gives the last words after finish, and does not start again', () => {
  const { recognition, finish, onHeard, onEnd } = listen();
  finish();
  expect(recognition.stop).toHaveBeenCalledOnce();
  recognition.onresult?.({ resultIndex: 0, results: [said('open billing', true)] });
  recognition.onend?.();
  vi.runAllTimers();
  expect(onHeard).toHaveBeenCalledWith('open billing');
  expect(onEnd).toHaveBeenCalledOnce();
  expect(recognition.start).toHaveBeenCalledOnce();
});

it('says "on this device" only when the browser is sure', async () => {
  const withAnswer = (status: string) =>
    class extends FakeRecognition {
      static available = () => Promise.resolve(status);
      get processLocally() {
        return false;
      }
    };
  expect(await canListenHere(FakeRecognition, 'en-US')).toBe(false);
  expect(await canListenHere(withAnswer('downloadable'), 'en-US')).toBe(false);
  expect(await canListenHere(withAnswer('available'), 'en-US')).toBe(true);
});

it('gives up when the microphone is blocked, but not after silence', () => {
  const { recognition, onProblem } = listen();
  recognition.onerror?.({ error: 'no-speech' });
  expect(onProblem).not.toHaveBeenCalled();
  recognition.onerror?.({ error: 'not-allowed' });
  recognition.onend?.();
  vi.runAllTimers();
  expect(onProblem).toHaveBeenCalledOnce();
  expect(recognition.start).toHaveBeenCalledOnce();
});

it('notices talking over the computer, but not its own voice or a click', () => {
  const isTalking = createTalkDetector();
  const own = Array.from({ length: 20 }, () => isTalking(0.04));
  expect(own).not.toContain(true);
  expect(isTalking(0.3)).toBe(false);
  expect(isTalking(0.04)).toBe(false);
  expect([0.3, 0.3, 0.3, 0.3].map(isTalking)).toEqual([false, false, false, true]);
});
