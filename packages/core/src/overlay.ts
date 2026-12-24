import { z } from 'zod';
import { BoxSchema, LineSchema } from './map.ts';
import { PartSchema } from './parts.ts';

/** A note or a decision the person saved on a box or a line. */
export const NoteSchema = z.object({
  id: z.string(),
  targetId: z.string(),
  targetKind: z.enum(['box', 'line']),
  kind: z.enum(['note', 'decision']),
  text: z.string(),
  author: z.string(),
  createdAt: z.string(),
  /** Set when the note was written during a review. */
  reviewId: z.string().optional(),
});
export type Note = z.infer<typeof NoteSchema>;

export const PointSchema = z.object({ x: z.number(), y: z.number() });
export type Point = z.infer<typeof PointSchema>;

/**
 * Everything the person adds on top of what readers find.
 * Stored apart from the read map, so reading the code again never loses it.
 */
export const OverlaySchema = z.object({
  schema: z.literal(1),
  /** Titles and summaries the person or the AI set, by box id. */
  titles: z.record(z.string(), z.string()),
  summaries: z.record(z.string(), z.string()),
  /** Box ids whose summary the AI wrote and the person has not changed. */
  aiSummaries: z.array(z.string()).optional(),
  /** The parts of the product, in the person's order. */
  parts: z.array(PartSchema).default([]),
  /** Business floor boxes. */
  goals: z.array(BoxSchema),
  /** Lines the person drew, including goal to box lines. */
  links: z.array(LineSchema),
  notes: z.array(NoteSchema),
  /** Saved box positions. First key is the view (parent box id), second is the box id. */
  positions: z.record(z.string(), z.record(z.string(), PointSchema)),
});
export type Overlay = z.infer<typeof OverlaySchema>;

export const emptyOverlay = (): Overlay => ({
  schema: 1,
  titles: {},
  summaries: {},
  parts: [],
  goals: [],
  links: [],
  notes: [],
  positions: {},
});
