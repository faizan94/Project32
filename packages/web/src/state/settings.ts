import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from './storageKey.ts';

export type Theme = 'dark' | 'light';
export type VoiceSpeed = 'slow' | 'normal' | 'fast';

interface Settings {
  theme: Theme;
  /** null means the server's default model. */
  model: string | null;
  inspectorWidth: number;
  /** null lets the window size decide. */
  reviewPanelOpen: boolean | null;
  /** A talk listens all the time, not only while a button is held. */
  openMic: boolean;
  /** The voice that speaks. null takes the best one there is. */
  voice: { name: string; lang: string } | null;
  voiceSpeed: VoiceSpeed;
  /** Long lines in a diff go on below instead of off the screen. */
  wrapLines: boolean;
  /** Opens the next file after a verdict. */
  moveOn: boolean;
}

/** Personal choices, kept in this browser. */
export const useSettings = create<Settings>()(
  persist(
    (): Settings => ({
      theme: 'dark',
      model: null,
      inspectorWidth: 460,
      reviewPanelOpen: null,
      openMic: false,
      voice: null,
      voiceSpeed: 'normal',
      wrapLines: true,
      moveOn: true,
    }),
    {
      name: storageKey('settings'),
    },
  ),
);
