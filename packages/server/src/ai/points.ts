import {
  settlePoints,
  type ChangePoint,
  type FileChange,
  type PointDraft,
  type Review,
} from '@p32/core';
import { z } from 'zod';
import { pool, type Project } from '../project.ts';
import { isIn, itemsOf, ownWords, type Ask } from './answer.ts';
import { changeText } from './context.ts';
import { batches, findPath } from './files.ts';
import { POINTS_SCHEMA, SYSTEM } from './prompts.ts';

const DraftItem = z.object({
  text: z.string(),
  kind: z.enum(['asked', 'extra']),
  files: z.array(z.string()),
  worry: z.string(),
  // A point is never lost over a missing mark.
  serious: z.boolean().default(false),
  breaks: z.string().default(''),
});

/** What a change does, one point for each behaviour. `kept` are points that stay as they are. */
export async function draftPoints(
  project: Project,
  review: Review,
  files: FileChange[],
  kept: ChangePoint[],
  ask: Ask,
): Promise<PointDraft[]> {
  const paths = files.map((file) => file.path);
  const partly = new Set<string>();

  async function draft(some: FileChange[], known: Pick<ChangePoint, 'text'>[], left = false) {
    const change = await changeText(project, review, some);
    for (const path of change.partly) partly.add(path);
    const prompt = [
      `# What the person asked for\n${review.intent || '(They did not write it down. Go by what the change is plainly for.)'}`,
      ...(known.length > 0
        ? [`# Points that are there already\n${known.map(({ text }) => `- ${text}`).join('\n')}`]
        : []),
      ...(left
        ? [
            'The files below are in no point yet. When a file belongs to a point above, give that point again with exactly the same text and this file. Else write a new point.',
          ]
        : known.length > 0
          ? ['Do not write the points above again.']
          : []),
      `# The change\n${change.text}`,
    ].join('\n\n');
    return itemsOf(await ask(SYSTEM.points, prompt, POINTS_SCHEMA), 'points', DraftItem).flatMap(
      (item): PointDraft[] => {
        const found = item.files.flatMap((given) => findPath(paths, given) ?? []);
        const text = ownWords(item.text);
        if (!text || found.length === 0) return [];
        const worry = ownWords(item.worry);
        // Only a sentence the person really wrote can be broken.
        const breaks = isIn(review.intent, item.breaks) ? ownWords(item.breaks) : '';
        return [
          {
            text,
            kind: item.kind,
            files: [...new Set(found)],
            worry,
            ...(worry && item.serious && { serious: true }),
            ...(worry && breaks && { breaks }),
          },
        ];
      },
    );
  }

  const parts = await pool(batches(files), 2, (batch) => draft(batch, kept));
  let drafts = joinSame(parts.flat());

  const asPoints = drafts.map((item, i): ChangePoint => ({ ...item, id: `${i}`, by: 'ai' }));
  const rest = settlePoints([...kept, ...asPoints], files).find((point) => point.kind === 'rest');
  if (rest) {
    const left = files.filter((file) => rest.files.includes(file.path));
    // Once for each of them. What is still in no point after that is shown as such.
    const more = await pool(batches(left), 2, (batch) => draft(batch, drafts, true));
    drafts = joinSame([...drafts, ...more.flat()]);
  }
  return drafts.map((item) => {
    const partlyRead = item.files.filter((path) => partly.has(path));
    return partlyRead.length > 0 ? { ...item, partlyRead } : item;
  });
}

/** Two drafts with the same words are one point about the files of both. */
function joinSame(drafts: PointDraft[]): PointDraft[] {
  const byText = new Map<string, PointDraft>();
  for (const item of drafts) {
    const same = byText.get(item.text.toLowerCase());
    byText.set(item.text.toLowerCase(), same ? join(same, item) : item);
  }
  return [...byText.values()];
}

function join(one: PointDraft, other: PointDraft): PointDraft {
  const both = [one, other];
  const breaks = one.breaks ?? other.breaks;
  return {
    text: one.text,
    // Nothing that nobody asked for may hide in a point that was asked for.
    kind: both.some((item) => item.kind === 'extra') ? 'extra' : 'asked',
    files: [...new Set(both.flatMap((item) => item.files))],
    worry: [...new Set(both.map((item) => item.worry).filter(Boolean))].join(' '),
    ...(both.some((item) => item.serious) && { serious: true }),
    ...(breaks && { breaks }),
  };
}
