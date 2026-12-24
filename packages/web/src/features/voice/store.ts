import { create } from 'zustand';
import { type Call, type CallState, startState } from './call.ts';

interface CallStore {
  on: boolean;
  state: CallState;
  call: Call | null;
}

export const useCall = create<CallStore>(() => ({ on: false, state: startState, call: null }));

export const startCall = (): void => useCall.setState({ on: true, state: startState });
export const hangUp = (): void => useCall.setState({ on: false });
