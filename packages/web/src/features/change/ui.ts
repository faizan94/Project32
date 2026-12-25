import { create } from 'zustand';

/** The decision made last, so it can be taken back after the page moved to the next point. */
export interface LastDecision {
  reviewId: string;
  pointId: string;
  /** "Accepted: the sentence of the point" */
  text: string;
  undo: () => void;
}

interface ChangeUi {
  dialog: 'start' | 'record' | null;
  /** The point whose files and code are open. Another point starts closed again. */
  codeOf: string | null;
  last: LastDecision | null;
}

/** What is open on the page. */
export const useChangeUi = create<ChangeUi>(() => ({ dialog: null, codeOf: null, last: null }));
export const openDialog = (dialog: 'start' | 'record'): void => useChangeUi.setState({ dialog });
export const closeDialog = (): void => useChangeUi.setState({ dialog: null });
export const toggleCode = (pointId: string): void =>
  useChangeUi.setState(({ codeOf }) => ({ codeOf: codeOf === pointId ? null : pointId }));
export const setLast = (last: LastDecision | null): void => useChangeUi.setState({ last });
