import type { Action } from '../../plugins/types.ts';

// Spoken text comes with marks and small words that are not in the titles.
const FILLER = new Set(['the', 'a', 'please', 'open', 'to', 'go']);
const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Higher is better. 0 means a word of the query is not found. */
function score(action: Action, query: string[]): number {
  const title = action.title.toLowerCase();
  const titleWords = words(action.title);
  const rest = `${action.group} ${action.keywords ?? ''} ${action.detail ?? ''}`.toLowerCase();
  let total = 0;
  for (const word of query) {
    if (titleWords.includes(word)) total += 6;
    else if (titleWords.some((part) => part.startsWith(word))) total += 4;
    else if (title.includes(word)) total += 2;
    else if (rest.includes(word)) total += 1;
    else return 0;
  }
  return total + (title.startsWith(query[0] ?? '') ? 1 : 0) + 1 / (title.length + 1);
}

/** The actions that fit the text, best first. Ties keep their order. */
export function searchActions(actions: Action[], text: string, limit = 60): Action[] {
  const all = words(text);
  if (all.length === 0) return actions.slice(0, limit);
  const main = all.filter((word) => !FILLER.has(word));
  const query = main.length > 0 ? main : all;
  return actions
    .map((action) => ({ action, value: score(action, query) }))
    .filter(({ value }) => value > 0)
    .toSorted((a, b) => b.value - a.value)
    .slice(0, limit)
    .map(({ action }) => action);
}
