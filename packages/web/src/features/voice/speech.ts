import { create } from 'zustand';
import { useSettings, type VoiceSpeed } from '../../state/settings.ts';
import type { Voice } from './call.ts';
import { spokenText } from './spokenText.ts';
import { pickVoice, rankVoices } from './voices.ts';

/** The commands are in English, so English is used when the person reads it. */
export const spokenLanguage = (): string =>
  navigator.languages.find((language) => language.startsWith('en')) ?? navigator.language;

/** Some browsers forget to say that they are done. This is longer than reading it takes. */
const longest = (text: string): number => 5000 + text.length * 130;

const SOFT = 0.5;
/** A breath between two sentences. */
const PAUSE = 140;
const RATE: Record<VoiceSpeed, number> = { slow: 0.88, normal: 1, fast: 1.18 };
/** The voice itself is the problem, not the text. */
const VOICE_FAILED = new Set(['network', 'synthesis-failed', 'voice-unavailable']);

// Tests run without a window, and some browsers cannot speak.
const speech =
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

/** The voices for the spoken language, the best first. */
export const useVoices = create<{ voices: SpeechSynthesisVoice[] }>(() => ({ voices: [] }));

if (speech) {
  const read = () =>
    useVoices.setState({ voices: rankVoices(speech.getVoices(), spokenLanguage()) });
  // Many browsers give an empty list first and tell when it is there. Not all can add a listener.
  speech.onvoiceschanged = read;
  read();
}

export const browserVoice: Voice | null = speech
  ? {
      say: (text, { soft, onEnd }) => {
        const words = spokenText(text);
        let timer: ReturnType<typeof setTimeout>;
        let isOver = false;
        const finish = () => {
          if (isOver) return;
          isOver = true;
          clearTimeout(timer);
          timer = setTimeout(onEnd, words ? PAUSE : 0);
        };
        const speak = (voices: SpeechSynthesisVoice[]) => {
          const { voice: chosen, voiceSpeed } = useSettings.getState();
          const voice = pickVoice(voices, chosen);
          const utterance = new SpeechSynthesisUtterance(words);
          if (voice) utterance.voice = voice;
          utterance.lang = voice?.lang.replace('_', '-') ?? spokenLanguage();
          utterance.rate = RATE[voiceSpeed];
          utterance.volume = soft ? SOFT : 1;
          utterance.onend = finish;
          utterance.onerror = ({ error }) => {
            if (isOver) return;
            const local = voices.filter((other) => other.localService);
            // Without a connection an online voice fails. Then one on this device says it.
            if (voice?.localService === false && local.length > 0 && VOICE_FAILED.has(error))
              speak(local);
            else finish();
          };
          speech.speak(utterance);
        };
        timer = setTimeout(() => {
          // It hangs. Clear it, or the next sentence waits behind it.
          speech.cancel();
          finish();
        }, longest(words));
        if (words) speak(useVoices.getState().voices);
        else finish();
        return () => {
          const wasOver = isOver;
          isOver = true;
          clearTimeout(timer);
          if (!wasOver) speech.cancel();
        };
      },
    }
  : null;
