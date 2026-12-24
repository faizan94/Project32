// Picks the voice that sounds most like a person, from what the browser offers.

/** The parts of SpeechSynthesisVoice that count here. */
export type VoiceInfo = Pick<
  SpeechSynthesisVoice,
  'name' | 'lang' | 'localService' | 'voiceURI' | 'default'
>;
/** How a chosen voice is remembered. */
export type VoiceChoice = Pick<VoiceInfo, 'name' | 'lang'>;

const NATURAL = /\b(natural|neural)\b/i;
const IMPROVED = /\b(premium|enhanced|siri)\b/i;
const GOOGLE = /^google\b/i;
const BASIC =
  /^microsoft (david|zira|mark|hazel|george|susan|james|catherine|linda|richard|ravi|heera|sean)\b|e-?speak|speechd|\bcompact\b/i;
/** Joke voices and very old ones that come with macOS. */
const NOVELTY =
  /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|ralph|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b|\beloquence\b/i;

/** 0 sounds best. */
function tier({ name, voiceURI }: VoiceInfo): number {
  const all = `${name} ${voiceURI}`;
  if (NATURAL.test(all)) return 0;
  if (NOVELTY.test(name) || /\beloquence\b/i.test(voiceURI)) return 5;
  if (IMPROVED.test(all)) return 1;
  if (GOOGLE.test(name)) return 2;
  return BASIC.test(name) || BASIC.test(voiceURI) ? 4 : 3;
}

export const isNatural = (voice: VoiceInfo): boolean => tier(voice) <= 1;
export const isBasic = (voice: VoiceInfo): boolean => tier(voice) >= 4;

/** Android writes en_US. */
const tag = (lang: string): string => lang.replace('_', '-').toLowerCase();
const base = (lang: string): string => tag(lang).split('-')[0] ?? '';

/** The voices for a language, the best sounding first. The first one is the default. */
export function rankVoices<V extends VoiceInfo>(voices: readonly V[], language: string): V[] {
  const order = (voice: V): number[] => [
    // A natural voice on this device wins from one that sends the text away.
    isNatural(voice) && voice.localService ? 0 : 1,
    tier(voice),
    tag(voice.lang) === tag(language) ? 0 : 1,
    voice.localService ? 0 : 1,
    voice.default ? 0 : 1,
  ];
  return voices
    .filter((voice) => base(voice.lang) === base(language))
    .map((voice) => ({ voice, order: order(voice) }))
    .toSorted((a, b) => {
      const at = a.order.findIndex((value, i) => value !== b.order[i]);
      return at < 0 ? 0 : (a.order[at] ?? 0) - (b.order[at] ?? 0);
    })
    .map(({ voice }) => voice);
}

export const isSame = (a: VoiceChoice, b: VoiceChoice): boolean =>
  a.name === b.name && a.lang === b.lang;

/** What the person chose, or the best one when that is not there. */
export const pickVoice = <V extends VoiceInfo>(
  ranked: readonly V[],
  chosen: VoiceChoice | null,
): V | undefined => ranked.find((voice) => chosen && isSame(voice, chosen)) ?? ranked[0];

/** Who gets the text to make the voice. null when it stays on this device. */
export function sentTo({ name, localService }: VoiceInfo): string | null {
  if (localService) return null;
  if (/^microsoft\b/i.test(name)) return 'Microsoft';
  return GOOGLE.test(name) ? 'Google' : 'the maker of this browser';
}

/** 'Microsoft Aria Online (Natural) - English (United States)' is 'Aria'. */
export const shortName = ({ name }: VoiceInfo): string =>
  name
    .replace(/ - .*$/, '')
    .replace(/^microsoft /i, '')
    .replace(/ online\b| ?\((natural|premium|enhanced)\)/gi, '')
    .trim() || name;

export function regionName({ lang }: VoiceInfo): string {
  try {
    return new Intl.DisplayNames('en', { type: 'language' }).of(lang.replace('_', '-')) ?? lang;
  } catch {
    return lang; // not a language code
  }
}
