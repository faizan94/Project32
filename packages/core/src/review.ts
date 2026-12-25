import { z } from 'zod';
import { byPath } from './by-path.ts';
import { FileChangeSchema, RefInfoSchema } from './change.ts';
import {
  ChangePointSchema,
  ExampleSchema,
  GonePointSchema,
  RunSchema,
  ServedSchema,
} from './points.ts';

/** A verdict on one changed file, from before points. Only shown in the record. */
export const FileVerdictSchema = z.object({
  verdict: z.enum(['ok', 'concern']),
  comment: z.string(),
  at: z.string(),
  /** Hash of the change the person looked at. If the change is different later, the verdict is stale. */
  fingerprint: z.string(),
});
export type FileVerdict = z.infer<typeof FileVerdictSchema>;

/** The log has this once the person rewrote the intent. From then on it is part of the evidence. */
export const INTENT_CHANGED = 'intent';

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
    'points',
    'label',
    'decision',
    'example',
    'runs',
    INTENT_CHANGED,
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
  /** ReviewState.version at that moment. */
  version: z.string().optional(),
  /** Who wrote the commits, from base to head. */
  madeBy: z.array(z.string()).optional(),
  /** Ids of the points that touched a risky part, as the parts were at signing. */
  needsEngineer: z.array(z.string()).optional(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

/** A review of the change between two versions, with its approval record. */
export const ReviewSchema = z.object({
  schema: z.literal(1),
  id: z.string(),
  title: z.string(),
  /** What the change was meant to do, in the person's words. The points are judged against it. */
  intent: z.string(),
  /** sha is the exact commit the change is compared with. Only the person moves it. */
  base: RefInfoSchema,
  /** True when the person chose to stay with that commit, whatever happens to the base branch. */
  basePinned: z.boolean().optional(),
  /** sha is where head was when the review was last saved. */
  head: RefInfoSchema,
  author: z.string(),
  createdAt: z.string(),
  /** Verdicts by file path, from before points. */
  files: byPath(FileVerdictSchema),
  /** Missing when nothing was drafted yet. An empty list is a start without AI. */
  points: z.array(ChangePointSchema).optional(),
  examples: z.array(ExampleSchema).optional(),
  /** The last run of each example on each side. */
  runs: z.array(RunSchema).optional(),
  /** Decided points that left the change when the AI read it again. */
  gone: z.array(GonePointSchema).optional(),
  /** What the last draft of examples left out, and why. One sentence each. */
  leftOut: z.array(z.string()).optional(),
  served: ServedSchema.optional(),
  approval: ApprovalSchema.optional(),
  log: z.array(ReviewEventSchema),
});
export type Review = z.infer<typeof ReviewSchema>;

export function reviewState(review: Review): 'open' | 'approved' | 'rejected' {
  return review.approval?.verdict ?? 'open';
}
