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
  /** What to do as soon as the talk is there. */
  first: ((call: Call) => void) | null;
  /** The person types. Then the box to type in gets the focus back after a dialog. */
  typing: boolean;
  /** The list of voices is open. */
  choosingVoice: boolean;
}

export const useCall = create<CallStore>(() => ({
  on: false,
  state: startState,
  call: null,
  first: null,
  typing: false,
  choosingVoice: false,
}));

export const startCall = (first: CallStore['first'] = null): void =>
  useCall.setState({ on: true, state: startState, typing: false, choosingVoice: false, first });

/** The talk bar is always there. Using it starts the talk. */
export const talk = {
  hear(text: string): void {
    const { call } = useCall.getState();
    if (call) return call.hear(text);
    startCall((started) => started.hear(text));
    useCall.setState({ typing: true });
  },
  hold(): void {
    const { call } = useCall.getState();
    if (call) call.hold();
    else startCall((started) => started.hold());
  },
  release(): void {
    const { call, first } = useCall.getState();
    if (first) useCall.setState({ first: null });
    else call?.release();
  },
};
/** Called once the talk is there. */
export function runFirst(): void {
  const { call, first } = useCall.getState();
  if (!call || !first) return;
  useCall.setState({ first: null });
  first(call);
}
export const setChoosingVoice = (choosingVoice: boolean): void =>
  useCall.setState({ choosingVoice });
/** The choice is kept for the next call. */
export function setOpenMic(openMic: boolean): void {
  useSettings.setState({ openMic });
  useCall.getState().call?.setOpenMic(openMic);
}

export const hangUp = (): void => useCall.setState({ on: false, first: null });
