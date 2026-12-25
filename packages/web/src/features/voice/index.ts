import { PRODUCT } from '@p32/core';
import { AudioLines, Mic, Volume2, X } from 'lucide-react';
import { useSettings } from '../../state/settings.ts';
import type { Action, Feature } from '../../plugins/types.ts';
import './call.css';
import { TalkBar } from './CallBar.tsx';
import { CallSession } from './CallSession.tsx';
import { nameAsOneWord } from './match.ts';
import { canDictate } from './recognition.ts';
import { browserVoice } from './speech.ts';
import {
  hangUp,
  setChoosingVoice,
  setOpenMic,
  startVoice,
  talkTo,
  useCall,
  useVoiceOn,
} from './store.ts';
import { VoiceDialog } from './VoiceDialog.tsx';

const group = 'App';

function useCallActions(): Action[] {
  const on = useCall((store) => store.on);
  const voiceOn = useVoiceOn();
  const openMic = useSettings((settings) => settings.openMic);
  const chooseVoice: Action = {
    id: 'choose-voice',
    title: 'Choose voice',
    group,
    keywords: 'sound speed slower faster robotic natural speak talk',
    icon: Volume2,
    phrases: ['change the voice', 'change your voice'],
    run: () => setChoosingVoice(true),
  };
  const actions: Action[] = canDictate && browserVoice ? [chooseVoice] : [];
  if (canDictate && !voiceOn)
    actions.push({
      id: 'call',
      title: talkTo,
      group,
      keywords: `hey hello start talking voice speak microphone ai call ${nameAsOneWord}`,
      icon: AudioLines,
      run: startVoice,
    });
  if (on)
    actions.push({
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
    });
  if (voiceOn)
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
    { id: 'talk-bar', slot: 'talk', Component: TalkBar },
    { id: 'call-session', slot: 'overlay', Component: CallSession },
    { id: 'choose-voice', slot: 'overlay', Component: VoiceDialog },
  ],
  useActions: useCallActions,
};
