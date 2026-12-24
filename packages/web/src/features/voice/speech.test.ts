import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubWindow } from '../../test/window.ts';

class Utterance {
  voice: { name: string } | null = null;
  lang = '';
  rate = 1;
  volume = 1;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  constructor(readonly text: string) {}
}
const voice = (name: string, localService: boolean) => ({
  name,
  lang: 'en-US',
  localService,
  voiceURI: name,
  default: false,
});
const david = voice('Microsoft David', true);
const aria = voice('Microsoft Aria Online (Natural)', false);

let said: Utterance[];
let list: ReturnType<typeof voice>[];
const engine = {
  getVoices: () => list,
  speak: (utterance: Utterance) => void said.push(utterance),
  cancel: vi.fn(),
  onvoiceschanged: () => undefined,
};

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  engine.cancel.mockClear();
  said = [];
  list = [];
  stubWindow();
  vi.stubGlobal('window', Object.assign(window, { speechSynthesis: engine }));
  vi.stubGlobal('navigator', { languages: ['de', 'en-US'], language: 'de' });
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open() {
  const { browserVoice } = await import('./speech.ts');
  if (!browserVoice) throw new Error('no voice');
  const onEnd = vi.fn();
  return { onEnd, say: (text: string) => browserVoice.say(text, { soft: false, onEnd }) };
}

it('takes the best voice, also when the list comes late', async () => {
  const { say } = await open();
  say('First.');
  expect(said[0]?.voice).toBeNull();
  expect(said[0]?.lang).toBe('en-US');
  list = [david, aria];
  engine.onvoiceschanged();
  say('Second.');
  expect(said[1]?.voice).toBe(aria);
});

it('pauses after a sentence and does not cancel', async () => {
  const { say, onEnd } = await open();
  say('Open `a.ts`.');
  said[0]?.onend?.();
  expect(onEnd).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(onEnd).toHaveBeenCalledOnce();
  expect(engine.cancel).not.toHaveBeenCalled();
});

it('is quiet after a stop, also in the pause', async () => {
  const { say, onEnd } = await open();
  say('One.')();
  expect(engine.cancel).toHaveBeenCalledOnce();
  said[0]?.onend?.();
  const stop = say('Two.');
  said[1]?.onend?.();
  stop();
  vi.runAllTimers();
  expect(onEnd).not.toHaveBeenCalled();
});

it('goes on when there is nothing to say or the browser never ends', async () => {
  const { say, onEnd } = await open();
  say('👍');
  vi.runAllTimers();
  expect(said).toEqual([]);
  expect(onEnd).toHaveBeenCalledOnce();
  say('Hangs.');
  vi.runAllTimers();
  expect(onEnd).toHaveBeenCalledTimes(2);
  expect(engine.cancel).toHaveBeenCalledOnce();
});

it('uses a voice on this device when an online one cannot be reached', async () => {
  list = [david, aria];
  const { say, onEnd } = await open();
  say('Hello.');
  said[0]?.onerror?.({ error: 'network' });
  expect(said[1]?.voice).toBe(david);
  said[1]?.onerror?.({ error: 'synthesis-failed' });
  vi.runAllTimers();
  expect(onEnd).toHaveBeenCalledOnce();
});
