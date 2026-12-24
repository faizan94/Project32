import { create } from 'zustand';

interface ChangeUi {
  dialog: 'start' | 'record' | null;
  /** The point whose code is open. Another point starts closed again. */
  codeOf: string | null;
}

/** What is open on the page. */
export const useChangeUi = create<ChangeUi>(() => ({ dialog: null, codeOf: null }));
export const openDialog = (dialog: 'start' | 'record'): void => useChangeUi.setState({ dialog });
export const closeDialog = (): void => useChangeUi.setState({ dialog: null });
export const toggleCode = (pointId: string): void =>
  useChangeUi.setState(({ codeOf }) => ({ codeOf: codeOf === pointId ? null : pointId }));
