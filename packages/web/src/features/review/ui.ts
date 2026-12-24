import { create } from 'zustand';

/** Which review dialog is open. */
export const useReviewUi = create<{ dialog: 'start' | 'record' | null }>(() => ({ dialog: null }));
export const openDialog = (dialog: 'start' | 'record'): void => useReviewUi.setState({ dialog });
export const closeDialog = (): void => useReviewUi.setState({ dialog: null });
