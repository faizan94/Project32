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

/** Text of the AI as one short line. */
export const line = (text: string, limit = 400): string =>
  text.replace(/\s+/g, ' ').trim().slice(0, limit);

// The prompts forbid these words too. Only a run or a person can say such a thing.
const CLAIMS =
  /\b(proven|proved|verified|safe(ly)?|low[- ]risk|no (\w+ )?effects?|not connected)\b/gi;

/** The AI's own words as one short line, without a claim that nobody checked. */
export const ownWords = (text: string, limit = 400): string =>
  line(text.replace(CLAIMS, '(claim left out)'), limit);
