import { PRODUCT } from '@p32/core';
import { AudioLines, Mic, Volume2, X } from 'lucide-react';
import { useSettings } from '../../state/settings.ts';
import type { Action, Feature } from '../../plugins/types.ts';
import './call.css';
import { MapCallBar } from './CallBar.tsx';
import { CallButton } from './CallButton.tsx';
import { CallSession } from './CallSession.tsx';
import { MicButton } from './MicButton.tsx';
import { nameAsOneWord } from './match.ts';
import { browserEars, canDictate } from './recognition.ts';
import { browserVoice } from './speech.ts';
import { hangUp, setChoosingVoice, setOpenMic, startCall, talkTo, useCall } from './store.ts';

const group = 'App';

function useCallActions(): Action[] {
  const on = useCall((store) => store.on);
  const openMic = useSettings((settings) => settings.openMic);
  // The list is in the bar of a talk, because a talk can also play the voice.
  const chooseVoice: Action = {
    id: 'choose-voice',
    title: 'Choose voice',
    group,
    keywords: 'sound speed slower faster robotic natural speak talk',
    icon: Volume2,
    phrases: ['change the voice', 'change your voice'],
    run: () => {
      if (!on) startCall();
      setChoosingVoice(true);
    },
  };
  const voiceActions = browserEars && browserVoice ? [chooseVoice] : [];
  if (!on) {
    const keywords = `hey hello start talking voice speak ai call ${nameAsOneWord}`;
    return [
      { id: 'call', title: talkTo, group, keywords, icon: AudioLines, run: startCall },
      ...voiceActions,
    ];
  }
  const actions: Action[] = [
    ...voiceActions,
    {
      id: 'hang-up',
      title: 'End the talk',
      group,
      keywords: `stop talking hang up call ${PRODUCT.name}`,
      icon: X,
      phrases: [
        'stop talking',
        `stop talking to ${PRODUCT.name}`,
        'stop the talk',
        'end this talk',
        'bye',
        `bye ${PRODUCT.name}`,
        'goodbye',
        `goodbye ${PRODUCT.name}`,
        'hang up',
        'end the call',
        'stop the call',
      ],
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
