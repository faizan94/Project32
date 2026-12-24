import clsx from 'clsx';
import { AudioLines, Check, Play, Volume2 } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { Popover } from '../../design/Popover.tsx';
import { Segmented } from '../../design/Segmented.tsx';
import { useSettings, type VoiceSpeed } from '../../state/settings.ts';
import { useVoices } from './speech.ts';
import { setChoosingVoice, useCall } from './store.ts';
import { isBasic, isNatural, isSame, pickVoice, regionName, sentTo, shortName } from './voices.ts';

const SAMPLE = 'This is how I sound. Shall we look at the next file?';

const speeds: { value: VoiceSpeed; label: string }[] = [
  { value: 'slow', label: 'A bit slower' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'A bit faster' },
];

/** Which voice speaks, and where its text goes. */
export function VoiceChoice() {
  const { voices } = useVoices();
  const chosen = useSettings((settings) => settings.voice);
  const open = useCall((store) => store.choosingVoice);
  const voice = pickVoice(voices, chosen);
  const maker = voice && sentTo(voice);
  return (
    <div className="flex items-center gap-2.5">
      <Popover
        side="top"
        open={open}
        onOpenChange={setChoosingVoice}
        trigger={({ toggle }) => (
          <Button icon={Volume2} aria-expanded={open} title="Choose voice" onClick={toggle}>
            Voice
          </Button>
        )}
      >
        {() => <VoiceMenu />}
      </Popover>
      <p className="min-w-0 flex-1 text-xs text-faint">
        {maker
          ? `The spoken text is sent to ${maker} to make the voice.`
          : voice
            ? 'Spoken by your browser on this device.'
            : 'This browser has not listed a voice for this language.'}
      </p>
    </div>
  );
}

function VoiceMenu() {
  const { voices } = useVoices();
  const { voice: chosen, voiceSpeed } = useSettings();
  const { state, call } = useCall();
  const current = pickVoice(voices, chosen);
  return (
    <div className="space-y-2 p-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">Choose voice</p>
        <Button
          icon={Play}
          disabled={state.phase === 'thinking' || state.held}
          onClick={() => call?.announce(SAMPLE)}
        >
          Try it
        </Button>
      </div>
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
