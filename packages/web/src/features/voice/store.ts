import { PRODUCT } from '@p32/core';
import { create } from 'zustand';
import { useSettings } from '../../state/settings.ts';
import { type Call, type CallState, startState } from './call.ts';

/** What the feature is called on screen. The code says call. */
export const talkTo = `Talk to ${PRODUCT.name}`;

interface CallStore {
  on: boolean;
  state: CallState;
  call: Call | null;
  /** The person types. Then the box to type in gets the focus back after a dialog. */
  typing: boolean;
  /** The list of voices is open. */
  choosingVoice: boolean;
}

export const useCall = create<CallStore>(() => ({
  on: false,
  state: startState,
  call: null,
  typing: false,
  choosingVoice: false,
}));

export const startCall = (): void =>
  useCall.setState({ on: true, state: startState, typing: false, choosingVoice: false });
export const setChoosingVoice = (choosingVoice: boolean): void =>
  useCall.setState({ choosingVoice });
/** The choice is kept for the next call. */
export function setOpenMic(openMic: boolean): void {
  useSettings.setState({ openMic });
  useCall.getState().call?.setOpenMic(openMic);
}

export const hangUp = (): void => useCall.setState({ on: false });
