import { create } from 'zustand';

/** The last verdict the server did not take, shown next to the verdict buttons. */
interface Refused {
  reviewId: string;
  paths: string[];
  text: string;
}

export const useRefused = create<{ refused: Refused | null }>(() => ({ refused: null }));
export const setRefused = (refused: Refused | null): void => useRefused.setState({ refused });
