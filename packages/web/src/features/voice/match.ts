import { PRODUCT } from '@p32/core';
import type { Action } from '../../plugins/types.ts';

// Matches what the person said with the commands, on this computer and without the AI.
// It only accepts a full match. A wrong guess is worse than asking the AI.

/** The name without spaces, the other way to write it. */
export const nameAsOneWord = PRODUCT.name.replace(/\s+/g, '').toLowerCase();
const NAME = PRODUCT.name
  .split(/\s+/)
  .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('[\\s-]*');
const anyName = new RegExp(`\\b${NAME}\\b`, 'gi');
/** 'Hey <name>, open billing'. Only at the start. Later in a line the name can be a box. */
const ADDRESS = new RegExp(`^\\W*(?:(?:hey|hi|hello)\\W+)?${NAME}\\b\\W*(?=\\w)`, 'i');

/** Words that carry no meaning in a command. Words such as 'can', 'I' or 'not' do carry one. */
const FILLER = new Set('please the a an hey claude'.split(' '));
/** 'Open billing', 'go to billing' and 'show me billing' all mean the same. */
const LEADING = new Set('open go to show me take select find see look at inside into'.split(' '));
/** 'The billing folder' is the box called billing. */
const TRAILING = new Set('box folder file module group'.split(' '));
/** Polite ways to start. Only for opening a box, which changes nothing. */
const POLITE =
  /^\W*(?:(?:please|hey|claude|just|(?:can|could|would|will) you|i want to|let me)\b\W*)+/i;

const splitWords = (text: string): string[] =>
  text
    .replace(anyName, nameAsOneWord)
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => (word === 'okay' ? 'ok' : word));

const withoutFiller = (text: string): string[] =>
  splitWords(text).filter((word) => !FILLER.has(word));

/** What is left of a sentence without the words that do not matter. */
function core(text: string): string {
  const words = withoutFiller(text);
  const start = words.findIndex((word) => !LEADING.has(word));
  return start < 0 ? '' : words.slice(start).join(' ');
}

const withoutTrailing = (words: string): string => {
  const list = words.split(' ');
  return list.length > 1 && TRAILING.has(list.at(-1) ?? '') ? list.slice(0, -1).join(' ') : words;
};

export interface Match {
  action: Action;
  /** What was said after a phrase that takes text. */
  said?: string;
}

export function matchLocal(spoken: string, actions: Action[]): Match | null {
  const text = spoken.replace(ADDRESS, '');
  const commands = actions.filter((action) => !action.boxId && !action.notOnCall);
  const exact = commands.find((action) => isCommand(text, action));
  if (exact) return { action: exact };
  for (const action of commands) {
    for (const phrase of action.phrases ?? []) {
      const said = phrase.endsWith('...') ? textAfter(text, phrase.slice(0, -3)) : '';
      if (said) return { action, said };
    }
  }
  const name = withoutTrailing(core(text.replace(POLITE, '')));
  const box = name ? matchBox(name, actions) : null;
  return box && { action: box };
}

function isCommand(text: string, { title, phrases = [], strict }: Action): boolean {
  if (!strict) {
    const wanted = core(text);
    return wanted !== '' && [title, ...phrases].some((phrase) => core(phrase) === wanted);
  }
  // 'Mark this ok?' asks for an opinion, and 'OK billing' may be the start of another sentence.
  if (text.includes('?')) return false;
  const wanted = withoutFiller(text).join(' ');
  return phrases.some((phrase) => withoutFiller(phrase).join(' ') === wanted);
}

/** The part of the text after a phrase, exactly as it was said. '' when it does not start with it. */
function textAfter(text: string, phrase: string): string {
  const wanted = withoutFiller(phrase);
  let next = 0;
  for (const found of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = found[0].toLowerCase();
    if (FILLER.has(word)) continue;
    if (word !== wanted[next]) return '';
    next += 1;
    if (next === wanted.length) {
      const rest = text.slice(found.index + word.length);
      // 'Add a concern? No.' is a question about it, not the text of one.
      return rest.startsWith('?') ? '' : rest.replace(/^[\s:,.-]+/, '').trim();
    }
  }
  return '';
}

const withoutEnding = (title: string): string => title.replace(/(?<=.)\.\w+$/, '');

/** The box with this name. Two boxes with the same name give null, so nothing wrong opens. */
function matchBox(name: string, actions: Action[]): Action | null {
  const boxes = actions.filter((action) => action.boxId);
  const only = (test: (action: Action) => boolean): Action | null => {
    const found = boxes.filter(test);
    return found.length === 1 ? (found[0] ?? null) : null;
  };
  return (
    only((action) => core(action.title) === name) ??
    only((action) => core(withoutEnding(action.title)) === name)
  );
}

/**
 * Reads the answer to an open question. Only these full lines count, never the AI.
 * no: only cancels. almost: sounds like a yes but is not the full one.
 */
export function matchAnswer(text: string): 'yes' | 'no' | 'almost' | null {
  const words = splitWords(text).join(' ');
  // 'Yes, confirm?' asks back.
  if (/^(yes )+(i |please )?confirm( it| this| that| please)?$/.test(words))
    return text.includes('?') ? 'almost' : 'yes';
  if (
    /^(no|nope|cancel|stop|never mind|don t|do not)( (no|cancel|stop|thanks|thank you|it|that|this|never mind|please))*$/.test(
      words,
    )
  )
    return 'no';
  if (
    /^(yes|yeah|yep|ok|sure|confirm|approve|reject|do it|go ahead)( (yes|ok|sure|confirm|please|do it|go ahead))*$/.test(
      words,
    )
  )
    return 'almost';
  return null;
}

export const isStop = (text: string): boolean =>
  /^(stop|stop talking|be quiet|quiet)$/.test(splitWords(text).join(' '));

/** Only gets its attention, or asks for the talk that is already on. */
export const isGreeting = (text: string): boolean =>
  new RegExp(
    `^((hey |hi |hello )?${nameAsOneWord}|(talk|speak) (to|with) ${nameAsOneWord}|start (talking|a talk|the talk|a call|the call)( (to|with) ${nameAsOneWord})?|call ${nameAsOneWord})$`,
  ).test(splitWords(text.replace(/\bplease\b/gi, '')).join(' '));
