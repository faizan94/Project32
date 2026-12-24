import { create } from 'zustand';
import { useSettings } from '../../state/settings.ts';
import { type Call, type CallState, startState } from './call.ts';

interface CallStore {
  on: boolean;
  state: CallState;
  call: Call | null;
  /** The person types. Then the box to type in gets the focus back after a dialog. */
  typing: boolean;
}

export const useCall = create<CallStore>(() => ({
  on: false,
  state: startState,
  call: null,
  typing: false,
}));

export const startCall = (): void =>
  useCall.setState({ on: true, state: startState, typing: false });
/** The choice is kept for the next call. */
export function setOpenMic(openMic: boolean): void {
  useSettings.setState({ openMic });
  useCall.getState().call?.setOpenMic(openMic);
}

export const hangUp = (): void => useCall.setState({ on: false });
