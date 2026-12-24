/** The part of the browser SpeechRecognition API used here. TypeScript has no types for it. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}
type RecognitionClass = new () => Recognition;

declare global {
  interface Window {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  }
}

const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition;
export const canDictate = Recognizer !== undefined;

const messages: Record<string, string> = {
  'not-allowed': 'The browser blocked the microphone. Allow it for this page and try again.',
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
  const recognition = new Recognizer();
  recognition.lang = navigator.language;
  recognition.interimResults = true;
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
