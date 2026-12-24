import { describe, expect, it } from 'vitest';
import {
  isBasic,
  isNatural,
  pickVoice,
  rankVoices,
  sentTo,
  shortName,
  type VoiceInfo,
} from './voices.ts';

const voice = (name: string, lang = 'en-US', more: Partial<VoiceInfo> = {}): VoiceInfo => ({
  name,
  lang,
  localService: true,
  voiceURI: name,
  default: false,
  ...more,
});
const online = { localService: false };
const apple = (kind: string, name: string, lang = 'en-US') =>
  voice(name, lang, { voiceURI: `com.apple.${kind}.${lang}.${name}` });

const chromeWindows = [
  voice('Microsoft David - English (United States)', 'en-US', { default: true }),
  voice('Microsoft Mark - English (United States)'),
  voice('Microsoft Zira - English (United States)'),
  voice('Google Deutsch', 'de-DE', online),
  voice('Google US English', 'en-US', online),
  voice('Google UK English Female', 'en-GB', online),
];
const edgeWindows = [
  voice('Microsoft David - English (United States)', 'en-US', { default: true }),
  voice('Microsoft Katja Online (Natural) - German (Germany)', 'de-DE', online),
  voice('Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB', online),
  voice('Microsoft Aria Online (Natural) - English (United States)', 'en-US', online),
];
const safariMac = [
  apple('speech.synthesis.voice', 'Albert'),
  apple('eloquence', 'Eddy'),
  apple('voice.compact', 'Samantha'),
  apple('voice.compact', 'Daniel', 'en-GB'),
  apple('voice.enhanced', 'Ava'),
];
const chromeMac = [
  voice('Bad News'),
  voice('Samantha', 'en-US', { default: true }),
  voice('Zarvox'),
  voice('Google US English', 'en-US', online),
  voice('Zoe (Premium)'),
];
const chromeAndroid = [
  voice('German Germany', 'de_DE'),
  voice('English United Kingdom', 'en_GB'),
  voice('English United States', 'en_US'),
];
const firefoxLinux = ['English (Great Britain)', 'English (America)'].map((name, i) =>
  voice(name, i ? 'en-US' : 'en-GB', { voiceURI: `urn:moz-tts:speechd:${name}?en` }),
);

describe('the default voice', () => {
  it.each([
    ['Chrome on Windows', chromeWindows, 'en-US', 'Google US English'],
    ['Chrome on Windows, British', chromeWindows, 'en-GB', 'Google UK English Female'],
    ['Edge on Windows', edgeWindows, 'en-US', 'Microsoft Aria Online (Natural)'],
    ['Edge on Windows, British', edgeWindows, 'en-GB', 'Microsoft Sonia Online (Natural)'],
    ['Safari on macOS', safariMac, 'en-US', 'Ava'],
    ['Safari on macOS, only basic', safariMac.slice(0, 4), 'en-GB', 'Daniel'],
    ['Chrome on macOS', chromeMac, 'en-US', 'Zoe (Premium)'],
    ['Chrome on macOS, nothing added', chromeMac.slice(0, 4), 'en-US', 'Google US English'],
    ['Chrome on Android', chromeAndroid, 'en-US', 'English United States'],
    ['Firefox on Linux', firefoxLinux, 'en-US', 'English (America)'],
  ])('%s', (_, voices, language, expected) => {
    expect(rankVoices(voices, language)[0]?.name).toContain(expected);
  });

  it('is a natural one on this device when there is one', () => {
    const local = voice('Microsoft Jenny (Natural) - English (United States)');
    expect(rankVoices([...edgeWindows, local], 'en-GB')[0]).toBe(local);
  });
});

it('puts joke voices last and leaves out other languages', () => {
  expect(rankVoices(chromeMac, 'en-US').map(({ name }) => name)).toEqual([
    'Zoe (Premium)',
    'Google US English',
    'Samantha',
    'Bad News',
    'Zarvox',
  ]);
  expect(rankVoices(chromeWindows, 'en-US').at(-1)?.name).toContain('Zira');
  expect(rankVoices(chromeAndroid, 'en-US')).toHaveLength(2);
  expect(rankVoices([], 'en-US')).toEqual([]);
});

it('keeps the choice of the person until that voice is gone', () => {
  const ranked = rankVoices(chromeWindows, 'en-US');
  const zira = { name: 'Microsoft Zira - English (United States)', lang: 'en-US' };
  expect(pickVoice(ranked, zira)?.name).toBe(zira.name);
  expect(pickVoice(ranked, { ...zira, name: 'Gone' })).toBe(ranked[0]);
  expect(pickVoice([], zira)).toBeUndefined();
});

it('knows natural and basic voices, and who gets the text', () => {
  expect(edgeWindows.map(isNatural)).toEqual([false, true, true, true]);
  expect(firefoxLinux.every(isBasic)).toBe(true);
  expect(chromeAndroid.some(isBasic)).toBe(false);
  expect(chromeWindows.map(sentTo)).toEqual([null, null, null, 'Google', 'Google', 'Google']);
  expect(edgeWindows.map(sentTo)).toEqual([null, 'Microsoft', 'Microsoft', 'Microsoft']);
  expect(sentTo(voice('Other', 'en-US', online))).toBe('the maker of this browser');
});

it('shortens names', () => {
  expect(edgeWindows.map(shortName)).toEqual(['David', 'Katja', 'Sonia', 'Aria']);
  expect(shortName(voice('Google US English'))).toBe('Google US English');
});
