import { create } from 'zustand';

/** Counts requests to fit the map in the window, so a command outside the map can ask for it. */
export const useFitRequests = create<{ count: number }>(() => ({ count: 0 }));
export const requestFit = (): void =>
  useFitRequests.setState(({ count }) => ({ count: count + 1 }));
