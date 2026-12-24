import { z } from 'zod';

/** The three floors of one map, top to bottom. */
export const FLOORS = ['business', 'architecture', 'code'] as const;
export const FloorSchema = z.enum(FLOORS);
export type Floor = z.infer<typeof FloorSchema>;

/**
 * goal: typed by the person (business floor).
 * part: a part of the product, made from an overlay part (business floor).
 * group: a folder-like part of the system (architecture floor).
 * file: one source file (code floor).
 */
export const BoxKindSchema = z.enum(['goal', 'part', 'group', 'file']);
export type BoxKind = z.infer<typeof BoxKindSchema>;

/** A named thing inside a file, such as a function or class. */
export const SymbolSchema = z.object({
  name: z.string(),
  kind: z.string(),
  line: z.number().int(),
  endLine: z.number().int(),
  exported: z.boolean(),
});
export type CodeSymbol = z.infer<typeof SymbolSchema>;

export const BoxSchema = z.object({
  /** Stable id. Readers build it from the path, never from order or random values. */
  id: z.string(),
  floor: FloorSchema,
  kind: BoxKindSchema,
  parentId: z.string().nullable(),
  title: z.string(),
  summary: z.string(),
  /** Repo relative path with forward slashes. Empty for goals. */
  path: z.string(),
  /** Files under this box. 1 for a file box. */
  fileCount: z.number().int(),
  /** Lines of code under this box. */
  lineCount: z.number().int(),
  language: z.string().optional(),
  symbols: z.array(SymbolSchema).optional(),
});
export type Box = z.infer<typeof BoxSchema>;

/**
 * import: found in code by a reader, always file to file.
 * link: drawn by the person, between any two boxes.
 * realizes: a goal is carried out by a group or file.
 */
export const LineKindSchema = z.enum(['import', 'link', 'realizes']);
export type LineKind = z.infer<typeof LineKindSchema>;

export const LineSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  kind: LineKindSchema,
  /** How many imports this line stands for. 1 for a single import. */
  weight: z.number().int(),
  /** Why the line exists, written by the person. */
  reason: z.string().optional(),
});
export type Line = z.infer<typeof LineSchema>;

/** Something a reader could not follow, so the map does not show it. */
export const GapSchema = z.object({
  path: z.string(),
  /**
   * language: code we have no parser for. parse: broken code.
   * unresolved: an import we could not follow. unreadable: the file could not be opened.
   */
  reason: z.enum(['language', 'parse', 'unresolved', 'unreadable']),
  /** language: its name, such as "Go". unresolved: the import. parse and unreadable: the error. */
  detail: z.string().optional(),
});
export type Gap = z.infer<typeof GapSchema>;

/** What a reader returns. Boxes and lines are sorted by id. */
export const MapDocSchema = z.object({
  schema: z.literal(1),
  boxes: z.array(BoxSchema),
  lines: z.array(LineSchema),
  /** Sorted by path, reason and detail. */
  gaps: z.array(GapSchema).optional(),
});
export type MapDoc = z.infer<typeof MapDocSchema>;

export const groupId = (path: string): string => `group:${path}`;
export const fileId = (path: string): string => `file:${path}`;
export const lineId = (from: string, to: string, kind: LineKind = 'import'): string =>
  `${kind}:${from}->${to}`;
/** The box at the top of the architecture floor. */
export const ROOT_ID = groupId('');
