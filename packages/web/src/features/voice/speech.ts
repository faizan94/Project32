import type { Voice } from './call.ts';

/** The commands are in English, so English is used when the person reads it. */
export const spokenLanguage = (): string =>
  navigator.languages.find((language) => language.startsWith('en')) ?? navigator.language;

/** Some browsers forget to say that they are done. This is longer than reading it takes. */
const longest = (text: string): number => 4000 + text.length * 110;

const SOFT = 0.5;

/** Leaves out the signs of markdown, which would be read out loud. */
export const plainText = (text: string): string => text.replace(/[*_`#>]+/g, '');

// Tests run without a window, and some browsers cannot speak.
const speech =
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

export const browserVoice: Voice | null = speech
  ? {
      say: (text, { soft, onEnd }) => {
        const utterance = new SpeechSynthesisUtterance(plainText(text));
        utterance.lang = spokenLanguage();
        utterance.volume = soft ? SOFT : 1;
        utterance.onend = onEnd;
        utterance.onerror = onEnd;
        const timer = setTimeout(onEnd, longest(text));
        speech.cancel();
        speech.speak(utterance);
        return () => {
          clearTimeout(timer);
          utterance.onend = null;
          utterance.onerror = null;
          speech.cancel();
        };
      },
    }
  : null;
