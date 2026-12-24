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

/** What an overlay from before parts looked like: goals, tied to boxes by 'realizes' lines. */
const WithGoals = z.looseObject({
  parts: z.array(PartSchema).default([]),
  goals: z.array(z.object({ id: z.string(), title: z.string(), summary: z.string() })).min(1),
  links: z.array(
    z.looseObject({ id: z.string(), from: z.string(), to: z.string(), kind: z.string() }),
  ),
  notes: z.array(z.looseObject({ targetId: z.string(), targetKind: z.string() })),
});

/** Turns goals into parts with the same id, so the notes on them stay. */
function goalsToParts(data: unknown): unknown {
  const read = WithGoals.safeParse(data);
  if (!read.success) return data;
  const { parts, goals, links, notes, ...rest } = read.data;
  const known = new Set(parts.map((part) => part.id));
  const ties = links.filter((line) => line.kind === 'realizes');
  // 'group:src/~files' stood for the loose files in src.
  const pathOf = (boxId: string): string =>
    boxId.replace(/^(group|file):/, '').replace(/(^|\/)~[a-z]+$/, '');
  const goalOf = new Map(ties.map((line) => [line.id, line.from]));
  return {
    ...rest,
    parts: [
      ...parts,
      ...goals
        .filter((goal) => !known.has(goal.id))
        .map(({ id, title, summary }) => ({
          id,
          title,
          summary,
          covers: [...new Set(ties.filter((line) => line.from === id).map(({ to }) => pathOf(to)))],
          risky: false,
          by: 'person',
        })),
    ],
    goals: [],
    links: links.filter((line) => line.kind !== 'realizes'),
    // A note on such a line has no line any more. It goes to the part.
    notes: notes.map((note) => {
      const targetId = goalOf.get(note.targetId);
      return targetId === undefined ? note : { ...note, targetId, targetKind: 'box' };
    }),
  };
}

/**
 * Everything the person adds on top of what readers find.
 * Stored apart from the read map, so reading the code again never loses it.
 */
const PlainOverlaySchema = z.object({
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
export const OverlaySchema = z.preprocess(goalsToParts, PlainOverlaySchema);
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
