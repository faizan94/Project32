import { Mic, Phone, PhoneOff } from 'lucide-react';
import { useSettings } from '../../state/settings.ts';
import type { Action, Feature } from '../../plugins/types.ts';
import './call.css';
import { MapCallBar } from './CallBar.tsx';
import { CallButton } from './CallButton.tsx';
import { CallSession } from './CallSession.tsx';
import { MicButton } from './MicButton.tsx';
import { canDictate } from './recognition.ts';
import { hangUp, setOpenMic, startCall, useCall } from './store.ts';

const group = 'App';

function useCallActions(): Action[] {
  const on = useCall((store) => store.on);
  const openMic = useSettings((settings) => settings.openMic);
  if (!on) {
    const keywords = 'voice talk speak ai';
    return [{ id: 'call', title: 'Start a call', group, keywords, icon: Phone, run: startCall }];
  }
  const actions: Action[] = [
    {
      id: 'hang-up',
      title: 'Hang up',
      group,
      icon: PhoneOff,
      phrases: ['end call', 'end the call', 'bye', 'goodbye'],
      run: hangUp,
    },
  ];
  if (canDictate)
    actions.push({
      id: 'open-mic',
      title: openMic ? 'Hold to talk' : 'Keep the microphone open',
      group,
      keywords: 'microphone mute push to talk',
      icon: Mic,
      phrases: openMic ? ['mute', 'close the microphone'] : ['unmute', 'open the microphone'],
      run: () => setOpenMic(!openMic),
    });
  return actions;
}

export const voice: Feature = {
  id: 'voice',
  parts: [
    { id: 'mic', slot: 'dictation', Component: MicButton },
    { id: 'call-button', slot: 'top-right', order: 20, Component: CallButton },
    { id: 'call-bar', slot: 'canvas', Component: MapCallBar },
    { id: 'call-session', slot: 'overlay', Component: CallSession },
  ],
  useActions: useCallActions,
};
