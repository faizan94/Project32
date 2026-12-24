import type { Action } from '../../plugins/types.ts';

// Matches what the person said with the commands, on this computer and without the AI.
// It only accepts a full match. A wrong guess is worse than asking the AI.

/** Words that carry no meaning in a command. */
const FILLER = new Set(
  'please can could would you the a an hey claude now just and then i want my'.split(' '),
);
/** 'Open billing', 'go to billing' and 'show me billing' all mean the same. */
const LEADING = new Set('open go to show me take select find see look at inside into'.split(' '));
/** 'The billing folder' is the box called billing. */
const TRAILING = new Set('box folder file module group'.split(' '));

const splitWords = (text: string): string[] =>
  text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => (word === 'okay' ? 'ok' : word));

/** What is left of a sentence without the words that do not matter. */
function core(text: string): string {
  const words = splitWords(text).filter((word) => !FILLER.has(word));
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

export function matchLocal(text: string, actions: Action[]): Match | null {
  const wanted = core(text);
  if (!wanted) return null;
  const commands = actions.filter((action) => !action.boxId);
  const exact = commands.find((action) =>
    [action.title, ...(action.phrases ?? [])].some((phrase) => core(phrase) === wanted),
  );
  if (exact) return { action: exact };
  for (const action of commands) {
    for (const phrase of action.phrases ?? []) {
      const said = phrase.endsWith('...') ? textAfter(text, phrase.slice(0, -3)) : '';
      if (said) return { action, said };
    }
  }
  const box = matchBox(withoutTrailing(wanted), actions);
  return box && { action: box };
}

/** The part of the text after a phrase, exactly as it was said. '' when it does not start with it. */
function textAfter(text: string, phrase: string): string {
  const wanted = splitWords(phrase).filter((word) => !FILLER.has(word));
  let next = 0;
  for (const found of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = found[0].toLowerCase();
    if (FILLER.has(word)) continue;
    if (word !== wanted[next]) return '';
    next += 1;
    if (next === wanted.length) {
      const rest = text.slice(found.index + word.length);
      return rest.replace(/^[\s:,.-]+/, '').trim();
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
 * Reads the answer to an open question. Only these words count, never the AI.
 * unclear: it sounds like a yes but is not the full one, so ask again.
 */
export function matchAnswer(text: string): 'yes' | 'no' | 'unclear' | null {
  const words = splitWords(text).join(' ');
  if (/^(yes )+(i )?confirm( it)?$/.test(words)) return 'yes';
  if (/^(no|cancel|no cancel|never mind|stop)$/.test(words)) return 'no';
  if (/^(yes|yeah|yep|ok|sure|confirm|approve|reject|do it|go ahead)$/.test(words))
    return 'unclear';
  return null;
}

/** The words of 'note: ...'. */
export const matchNote = (text: string): string =>
  textAfter(text, 'add note') || textAfter(text, 'note');

export const isStop = (text: string): boolean =>
  /^(stop|stop talking|be quiet|quiet)$/.test(splitWords(text).join(' '));
