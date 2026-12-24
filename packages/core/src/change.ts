import { z } from 'zod';
import { MapDocSchema } from './map.ts';

/** One side of a comparison. sha is the commit, or 'WORKTREE' for files on disk. */
export const RefInfoSchema = z.object({ ref: z.string(), sha: z.string() });
export type RefInfo = z.infer<typeof RefInfoSchema>;
export const WORKTREE = 'WORKTREE';

/** Stands for 'nothing'. As the base of a review it makes every file count as new. */
export const EMPTY = 'EMPTY';

/** What git says happened to one file. */
export const FileChangeSchema = z.object({
  path: z.string(),
  /** The old path when the file was renamed or moved. */
  oldPath: z.string().optional(),
  status: z.enum(['added', 'modified', 'removed', 'renamed']),
  additions: z.number().int(),
  deletions: z.number().int(),
  binary: z.boolean(),
});
export type FileChange = z.infer<typeof FileChangeSchema>;

/** What happened to a box. moved means renamed or moved with no content change. */
export const ChangeStatusSchema = z.enum(['added', 'changed', 'removed', 'moved', 'unchanged']);
export type ChangeStatus = z.infer<typeof ChangeStatusSchema>;

export const BoxChangeSchema = z.object({
  status: ChangeStatusSchema,
  /** Changed files under this box. */
  files: z.number().int(),
  additions: z.number().int(),
  deletions: z.number().int(),
  /** Where the box came from, when it moved. */
  oldPath: z.string().optional(),
});
export type BoxChange = z.infer<typeof BoxChangeSchema>;

/** Two versions of the map laid over each other. */
export const MapDiffSchema = z.object({
  base: RefInfoSchema,
  head: RefInfoSchema,
  files: z.array(FileChangeSchema),
  /** The head map plus boxes and lines that only exist in base, so removed things can be shown. */
  map: MapDocSchema,
  /** Only boxes that are not 'unchanged' are listed. */
  boxes: z.record(z.string(), BoxChangeSchema),
  /** Only import lines that were added or removed are listed. */
  lines: z.record(z.string(), z.enum(['added', 'removed'])),
});
export type MapDiff = z.infer<typeof MapDiffSchema>;
