import type { z } from 'zod';

/** Asks the AI for an answer that follows a schema. */
export type Ask = (
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
) => Promise<unknown>;

/**
 * The items of a list in an AI answer. An item of the wrong shape is left out, and so is every
 * field we did not ask for: the AI cannot bring a decision, a label or a result in with it.
 */
export function itemsOf<T>(answer: unknown, name: string, item: z.ZodType<T>): T[] {
  const list = (answer as Record<string, unknown> | null | undefined)?.[name];
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry) => {
    const parsed = item.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

const CUT = ' (cut)';

/** Text of the AI as one line. One that is too long says that it was cut. */
export function line(text: string, limit = 400): string {
  const whole = text.replace(/\s+/g, ' ').trim();
  return whole.length <= limit ? whole : `${whole.slice(0, limit - CUT.length).trimEnd()}${CUT}`;
}

const words = (text: string): string =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');

/** True when both say the same, whatever the spaces, quotes, capitals and full stops. */
export const sameWords = (a: string, b: string): boolean => words(a) === words(b);

/** True when the person really wrote this sentence. Spaces, quotes and full stops may differ. */
export const isIn = (intent: string, sentence: string): boolean =>
  words(sentence) !== '' && ` ${words(intent)} `.includes(` ${words(sentence)} `);

// The prompts forbid these words too. Only a run or a person can say such a thing.
const CLAIMS =
  /\b(proven|proved|verified|safe(ly)?|low[- ]risk|no (\w+ )?effects?|not connected)\b/gi;

/** The AI's own words as one line, without a claim that nobody checked. */
export const ownWords = (text: string, limit = 400): string =>
  line(text.replace(CLAIMS, '(claim left out)'), limit);
