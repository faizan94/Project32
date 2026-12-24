import { z } from 'zod';

const isRecord = (data: unknown): data is Record<string, unknown> =>
  typeof data === 'object' && data !== null && !Array.isArray(data);

/** Values by file path. Not z.record, which drops a file named "__proto__". */
export const byPath = <T>(value: z.ZodType<T>) =>
  z.custom<Record<string, unknown>>(isRecord).transform((data, ctx): Record<string, T> => {
    const entries: [string, T][] = [];
    for (const [path, item] of Object.entries(data)) {
      const parsed = value.safeParse(item);
      if (parsed.success) entries.push([path, parsed.data]);
      else ctx.addIssue({ code: 'custom', path: [path], message: 'Wrong value for this file.' });
    }
    return Object.fromEntries(entries);
  });

/** Sets a value by file path. A plain assignment would not keep a file named "__proto__". */
export function setByPath<T>(record: Record<string, T>, path: string, value: T): void {
  Object.defineProperty(record, path, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

/** A plain lookup would find built-in things for a file named "constructor". */
export const ownValue = <T>(record: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;
