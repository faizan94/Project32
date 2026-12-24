import { create } from 'zustand';
import type { Ears } from './call.ts';
import { spokenLanguage } from './speech.ts';

/** The part of the browser SpeechRecognition API used here. TypeScript has no types for it. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: ResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  /** Stops listening. The last words still come. */
  stop: () => void;
  abort: () => void;
  /** New browsers: no sound leaves this computer. */
  processLocally?: boolean;
}
interface ResultEvent {
  /** The first result that is new. */
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
export interface RecognitionClass {
  new (): Recognition;
  /** New browsers: says 'available' when the language is on this computer. */
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
}

declare global {
  interface Window {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  }
}

// Tests run without a window.
const Recognizer =
  typeof window === 'undefined'
    ? undefined
    : (window.SpeechRecognition ?? window.webkitSpeechRecognition);
export const canDictate = Recognizer !== undefined;

/** Whether speech on a call becomes text on this computer. Until that is sure, it does not. */
export const useOnDevice = create<{ onDevice: boolean }>(() => ({ onDevice: false }));

/** Only uses what is already installed. It never downloads a language by itself. */
export async function canListenHere(Recognizer: RecognitionClass, lang: string): Promise<boolean> {
  if (!Recognizer.available || !('processLocally' in Recognizer.prototype)) return false;
  try {
    return (await Recognizer.available({ langs: [lang], processLocally: true })) === 'available';
  } catch {
    return false;
  }
}

if (Recognizer)
  void canListenHere(Recognizer, spokenLanguage()).then((onDevice) =>
    useOnDevice.setState({ onDevice }),
  );

function make(Recognizer: RecognitionClass, lang: string): Recognition {
  const recognition = new Recognizer();
  recognition.lang = lang;
  recognition.interimResults = true;
  if (useOnDevice.getState().onDevice && lang === spokenLanguage())
    recognition.processLocally = true;
  return recognition;
}

const messages: Record<string, string> = {
  'not-allowed': 'The browser blocked the microphone. Allow it for this page and try again.',
  'service-not-allowed': 'This browser does not allow voice input here.',
  'audio-capture': 'No microphone found.',
  network: 'The browser could not reach its speech service.',
};

interface Listener {
  onText: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

/** Listens for one phrase. Gives the text as it grows. Returns a function that stops it. */
export function listen({ onText, onError, onEnd }: Listener): () => void {
  if (!Recognizer) return () => undefined;
  const recognition = make(Recognizer, navigator.language);
  recognition.onresult = ({ results }) =>
    onText(Array.from(results, (result) => result[0]?.transcript ?? '').join(''));
  recognition.onerror = ({ error }) => {
    if (error !== 'aborted' && error !== 'no-speech')
      onError(messages[error] ?? `Voice input failed: ${error}`);
  };
  recognition.onend = onEnd;
  recognition.start();
  return () => recognition.abort();
}

/** Browsers stop listening after a pause. A short wait keeps a broken one from spinning. */
const RESTART_DELAY = 250;

/** Listens until it is stopped. Starts again when the browser ends it by itself. */
export function createEars(Recognizer: RecognitionClass): Ears {
  return {
    start: ({ onLive, onHeard, onProblem, onEnd }) => {
      let on = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let finishing = false;
      const recognition = make(Recognizer, spokenLanguage());
      recognition.continuous = true;
      recognition.onresult = ({ results, resultIndex }) => {
        let live = '';
        for (const result of Array.from(results).slice(resultIndex)) {
          const text = result[0]?.transcript ?? '';
          if (!result.isFinal) live += text;
          // Hearing something can stop the ears, so check each time.
          else if (on) onHeard(text);
        }
        if (on && live) onLive(live);
      };
      recognition.onerror = ({ error }) => {
        if (!on || error === 'aborted' || error === 'no-speech') return;
        on = false;
        onProblem(messages[error] ?? `Voice input failed: ${error}`);
      };
      recognition.onend = () => {
        if (!on) return;
        if (finishing) onEnd();
        else timer = setTimeout(() => recognition.start(), RESTART_DELAY);
      };
      recognition.start();
      return {
        finish: () => {
          finishing = true;
          clearTimeout(timer);
          recognition.stop();
        },
        stop: () => {
          on = false;
          clearTimeout(timer);
          recognition.abort();
        },
      };
    },
  };
}

export const browserEars = Recognizer ? createEars(Recognizer) : null;
