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
  /** The window to pick a voice is open. */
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

const startCall = (first: CallStore['first']): void =>
  useCall.setState({ on: true, state: startState, typing: false, first });

/** The talk bar is always there. Using it starts the talk. */
export const talk = {
  hear(text: string): void {
    const { call } = useCall.getState();
    if (call) return call.hear(text);
    startCall((started) => started.hear(text));
    useCall.setState({ typing: true });
  },
  hold(): void {
    useCall.getState().call?.hold();
  },
  release(): void {
    useCall.getState().call?.release();
  },
};

/** The person clicked the microphone. Before that the talk is only text. */
export function startVoice(): void {
  const listen = (call: Call) => call.setOpenMic(useSettings.getState().openMic);
  const { call } = useCall.getState();
  if (call) listen(call);
  else startCall(listen);
}
export const useVoiceOn = (): boolean => useCall(({ on, state }) => on && !state.noMic);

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
