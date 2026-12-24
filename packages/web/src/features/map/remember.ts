import { storageKey } from '../../state/storageKey.ts';
import { type Layout, type LayoutResult, RULES } from './layout.ts';

const PREFIX = `${storageKey('layout')}:`;

/** A short name for a text. Equal names are told apart by the text itself, see below. */
function shortName(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return hash.toString(36);
}

/** Keeps layouts for this tab. The same input gives the same layout, so a reload need not wait. */
export function remembered(layout: Layout, store: Storage): Layout {
  return async (input) => {
    const question = RULES + JSON.stringify(input);
    const key = PREFIX + shortName(question);
    const known = read(store, key, question);
    if (known) return known;
    const result = await layout(input);
    save(store, key, { question, result });
    return result;
  };
}

function read(store: Storage, key: string, question: string): LayoutResult | null {
  try {
    const saved = JSON.parse(store.getItem(key) ?? 'null') as {
      question: string;
      result: LayoutResult;
    } | null;
    return saved?.question === question ? saved.result : null;
  } catch {
    return null;
  }
}

/** A full store is emptied. Forgetting only costs time. */
function save(store: Storage, key: string, value: { question: string; result: LayoutResult }) {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    for (const old of Object.keys(store)) if (old.startsWith(PREFIX)) store.removeItem(old);
  }
}
