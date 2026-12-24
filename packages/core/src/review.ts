import { z } from 'zod';
import { FileChangeSchema, RefInfoSchema } from './change.ts';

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

/** The person's verdict on one changed file. */
export const FileVerdictSchema = z.object({
  verdict: z.enum(['ok', 'concern']),
  comment: z.string(),
  at: z.string(),
  /** Hash of the change the person looked at. If the change is different later, the verdict is stale. */
  fingerprint: z.string(),
});
export type FileVerdict = z.infer<typeof FileVerdictSchema>;

/** One line in the record of what the person looked at and did. */
export const ReviewEventSchema = z.object({
  at: z.string(),
  by: z.string(),
  type: z.enum([
    'created',
    'opened',
    'verdict',
    'cleared',
    'note',
    'ai',
    'base',
    'approved',
    'rejected',
    'reopened',
  ]),
  /** Box id or file path the event is about. */
  target: z.string().optional(),
  detail: z.string().optional(),
});
export type ReviewEvent = z.infer<typeof ReviewEventSchema>;

export const ApprovalSchema = z.object({
  verdict: z.enum(['approved', 'rejected']),
  by: z.string(),
  at: z.string(),
  /** The exact commit that was approved. */
  headSha: z.string(),
  /** The commit it was compared with. */
  baseSha: z.string(),
  note: z.string(),
  /** The changed files as they were at approval. The record is built from this, not from later code. */
  files: z.array(FileChangeSchema),
  /** Hash of each of those changes at that moment. Missing in reviews closed by older versions. */
  fingerprints: byPath(z.string()).optional(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

/** A review of the change between two versions, with its approval record. */
export const ReviewSchema = z.object({
  schema: z.literal(1),
  id: z.string(),
  title: z.string(),
  /** What the change was meant to do, in the person's words. Used to spot drift. */
  intent: z.string(),
  /** sha is the exact commit the change is compared with. Only the person moves it. */
  base: RefInfoSchema,
  /** True when the person chose to stay with that commit, whatever happens to the base branch. */
  basePinned: z.boolean().optional(),
  /** sha is where head was when the review was last saved. */
  head: RefInfoSchema,
  author: z.string(),
  createdAt: z.string(),
  /** Verdicts by file path. */
  files: byPath(FileVerdictSchema),
  approval: ApprovalSchema.optional(),
  log: z.array(ReviewEventSchema),
});
export type Review = z.infer<typeof ReviewSchema>;

/** Where a review stands. Computed, never stored. */
export interface ReviewProgress {
  total: number;
  ok: number;
  concern: number;
  /** Files whose code changed after the person gave a verdict. */
  stale: string[];
  /** Changed files with no valid verdict yet. */
  open: string[];
  canApprove: boolean;
}
