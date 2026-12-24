import {
  settlePoints,
  type ChangePoint,
  type FileChange,
  type PointDraft,
  type Review,
} from '@p32/core';
import { z } from 'zod';
import { pool, type Project } from '../project.ts';
import { itemsOf, ownWords, type Ask } from './answer.ts';
import { changeText } from './context.ts';
import { batches, findPath } from './files.ts';
import { GROUPS_SCHEMA, POINTS_SCHEMA, SYSTEM } from './prompts.ts';

/** More than this nobody reads. */
export const MAX_POINTS = 7;

const DraftItem = z.object({
  text: z.string(),
  kind: z.enum(['asked', 'extra']),
  files: z.array(z.string()),
  worry: z.string(),
});
const GroupItem = z.object({ text: z.string(), numbers: z.array(z.number()) });

/** What a change does, as at most `room` points. `kept` are points that stay as they are. */
export async function draftPoints(
  project: Project,
  review: Review,
  files: FileChange[],
  kept: ChangePoint[],
  room: number,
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
        return [{ text, kind: item.kind, files: [...new Set(found)], worry: ownWords(item.worry) }];
      },
    );
  }

  const parts = await pool(batches(files), 2, (batch) => draft(batch, kept));
  let drafts = joinSame(parts.flat());

  const asPoints = drafts.map((item, i): ChangePoint => ({ ...item, id: `${i}`, by: 'ai' }));
  const rest = settlePoints([...kept, ...asPoints], files).find((point) => point.kind === 'rest');
  if (rest) {
    const left = files.filter((file) => rest.files.includes(file.path));
    // Once, and only the first part of them. What is still left is shown as left.
    drafts = joinSame([...drafts, ...(await draft(batches(left)[0] ?? [], drafts, true))]);
  }
  if (drafts.length > room) drafts = await group(drafts, room, ask);
  return drafts.slice(0, room).map((item) => {
    const partlyRead = item.files.filter((path) => partly.has(path));
    return partlyRead.length > 0 ? { ...item, partlyRead } : item;
  });
}

/** Two drafts with the same words are one point about the files of both. */
function joinSame(drafts: PointDraft[]): PointDraft[] {
  const byText = new Map<string, PointDraft>();
  for (const item of drafts) {
    const same = byText.get(item.text.toLowerCase());
    byText.set(item.text.toLowerCase(), same ? join([same, item], same.text) : item);
  }
  return [...byText.values()];
}

function join(drafts: PointDraft[], text: string): PointDraft {
  return {
    text,
    // Nothing that nobody asked for may hide in a point that was asked for.
    kind: drafts.some((item) => item.kind === 'extra') ? 'extra' : 'asked',
    files: [...new Set(drafts.flatMap((item) => item.files))],
    worry: [...new Set(drafts.map((item) => item.worry).filter(Boolean))].join(' '),
  };
}

/** The AI only says which drafts belong together. Which files they are about is known already. */
async function group(drafts: PointDraft[], most: number, ask: Ask): Promise<PointDraft[]> {
  const listed = drafts.map((item, i) => `${i + 1}. (${item.kind}) ${item.text}`);
  const prompt = `# Points\n${listed.join('\n')}\n\nMake at most ${most} groups.`;
  const answer = await ask(SYSTEM.groups, prompt, GROUPS_SCHEMA);
  const left = new Map(drafts.map((item, i) => [i + 1, item]));
  const joined = itemsOf(answer, 'groups', GroupItem).flatMap(({ text, numbers }) => {
    const members = [...new Set(numbers)].flatMap((n) => left.get(n) ?? []);
    for (const n of numbers) left.delete(n);
    const [first, ...others] = members;
    if (!first) return [];
    return others.length === 0 ? [first] : [join(members, ownWords(text) || first.text)];
  });
  return [...joined, ...left.values()];
}
