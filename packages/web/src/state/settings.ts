import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'dark' | 'light';

interface Settings {
  theme: Theme;
  /** null means the server's default model. */
  model: string | null;
  inspectorWidth: number;
  /** null lets the window size decide. */
  reviewPanelOpen: boolean | null;
}

/** Personal choices, kept in this browser. */
export const useSettings = create<Settings>()(
  persist(
    (): Settings => ({ theme: 'dark', model: null, inspectorWidth: 460, reviewPanelOpen: null }),
    {
      name: 'p32-settings',
    },
  ),
);
