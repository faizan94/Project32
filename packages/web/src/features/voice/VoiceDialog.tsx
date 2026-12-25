import clsx from 'clsx';
import { AudioLines, Check, Play } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { Segmented } from '../../design/Segmented.tsx';
import { useSettings, type VoiceSpeed } from '../../state/settings.ts';
import { browserVoice, useVoices } from './speech.ts';
import { setChoosingVoice, useCall, useVoiceOn } from './store.ts';
import { isBasic, isNatural, isSame, pickVoice, regionName, sentTo, shortName } from './voices.ts';

const SAMPLE = 'This is how I sound. Shall we look at the next file?';

const speeds: { value: VoiceSpeed; label: string }[] = [
  { value: 'slow', label: 'A bit slower' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'A bit faster' },
];

/** Picks the voice that speaks. Opened from the command list. */
export function VoiceDialog() {
  const open = useCall((store) => store.choosingVoice);
  return (
    open && (
      <Dialog title="Choose voice" onClose={() => setChoosingVoice(false)}>
        <VoiceMenu />
      </Dialog>
    )
  );
}

function VoiceMenu() {
  const { voices } = useVoices();
  const { voice: chosen, voiceSpeed } = useSettings();
  const { state, call } = useCall();
  const voiceOn = useVoiceOn();
  const current = pickVoice(voices, chosen);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const play = () => {
    // During a talk the call plays it, so that it does not hear itself.
    if (voiceOn) return call?.announce(SAMPLE);
    stop.current?.();
    stop.current = browserVoice?.say(SAMPLE, { soft: false, onEnd: () => undefined });
  };
  return (
    <div className="space-y-3">
      <Button
        icon={Play}
        disabled={voiceOn && (state.phase === 'thinking' || state.held)}
        onClick={play}
      >
        Try it
      </Button>
      <Segmented
        label="Speed"
        value={voiceSpeed}
        options={speeds}
        onChange={(speed) => useSettings.setState({ voiceSpeed: speed })}
      />
      {voices.length > 0 && voices.every(isBasic) && (
        <p className="text-xs text-changed">
          This browser only has basic voices. Microsoft Edge has natural ones built in.
        </p>
      )}
      <ul aria-label="Voices" className="max-h-56 overflow-auto">
        {voices.map((voice, i) => {
          const isCurrent = current !== undefined && isSame(voice, current);
          const maker = sentTo(voice);
          return (
            <li key={i}>
              <button
                type="button"
                aria-pressed={isCurrent}
                onClick={() =>
                  useSettings.setState({ voice: { name: voice.name, lang: voice.lang } })
                }
                className={clsx(
                  'flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-hover',
                  isCurrent && 'bg-hover',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{shortName(voice)}</span>
                  <span className="block truncate text-xs text-faint">
                    {regionName(voice)}, {maker ? `text sent to ${maker}` : 'on this device'}
                  </span>
                </span>
                {isNatural(voice) && (
                  <span className="flex shrink-0 items-center gap-1 text-xs text-added">
                    <AudioLines size={12} aria-hidden />
                    Sounds best
                  </span>
                )}
                {isCurrent && <Check size={14} className="shrink-0 text-accent" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
