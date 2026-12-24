import { WORKTREE, mergeParts, type MapDoc, type Part } from '@p32/core';
import { z } from 'zod';
import { bad } from '../errors.ts';
import type { Project } from '../project.ts';
import { itemsOf, ownWords, type Ask } from './answer.ts';
import { clip } from './context.ts';
import { PARTS_SCHEMA, SYSTEM } from './prompts.ts';

const MAX_PARTS = 9;
const README_LIMIT = 6_000;
// Folders and files named to the AI. Enough to tell what a folder is for.
const MAX_FOLDERS = 400;
const NAMES_PER_FOLDER = 12;

const DraftItem = z.object({
  key: z.string(),
  title: z.string(),
  summary: z.string(),
  covers: z.array(z.string()),
  risky: z.boolean(),
});

/** Parts of the product for the person to correct. The person's own parts stay as they are. */
export async function draftParts(project: Project, ask: Ask): Promise<Part[]> {
  const [map, { parts: old }] = await Promise.all([project.mapAt(), project.store.readOverlay()]);
  const { text, places } = folders(map);
  if (places.size === 0) throw bad('There are no files here to draw boxes for.');
  const readme = [...places].find((path) => /^readme(\.md)?$/i.test(path));
  const about = readme ? await project.git.fileAt(WORKTREE, readme) : null;
  const own = old.filter((part) => part.by === 'person');
  const prompt = [
    ...(about ? [`# README\n${clip(about, README_LIMIT)}`] : []),
    `# Folders and files\n${text}`,
    ...(own.length > 0
      ? [
          `# Boxes the person made. Leave them and what they cover out\n${own.map(({ title, covers }) => `- ${title}: ${covers.join(', ')}`).join('\n')}`,
        ]
      : []),
  ].join('\n\n');

  const taken = new Set<string>();
  const drafts = itemsOf(await ask(SYSTEM.parts, prompt, PARTS_SCHEMA), 'parts', DraftItem)
    .slice(0, MAX_PARTS)
    .flatMap((item): Part[] => {
      const covers: string[] = [];
      for (const given of item.covers) {
        const path = given.trim().replace(/^\.\//, '').replace(/\/+$/, '');
        // Only what is really there, and each place in one part.
        if (!places.has(path) || taken.has(path)) continue;
        taken.add(path);
        covers.push(path);
      }
      const title = ownWords(item.title, 60);
      if (!title || covers.length === 0) return [];
      const id = `part:${item.key.toLowerCase()}`;
      return [
        { id, title, summary: ownWords(item.summary, 200), covers, risky: item.risky, by: 'ai' },
      ];
    });
  if (drafts.length === 0) throw bad('The AI named no box for these folders. Try again.');
  return mergeParts(map, old, drafts);
}

/** The folders with the files in them, and every place a part may cover. */
function folders(map: MapDoc): { text: string; places: Set<string> } {
  const names = new Map<string, string[]>();
  const places = new Set<string>();
  for (const { kind, path } of map.boxes) {
    if (kind !== 'file') continue;
    places.add(path);
    const steps = path.split('/');
    for (let i = 1; i < steps.length; i += 1) places.add(steps.slice(0, i).join('/'));
    const folder = steps.slice(0, -1).join('/');
    names.set(folder, [...(names.get(folder) ?? []), steps.at(-1) ?? '']);
  }
  const rows = [...names]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([folder, files]) => {
      if (folder === '') return files.map((name) => `- ${name}`);
      const more =
        files.length > NAMES_PER_FOLDER ? ` and ${files.length - NAMES_PER_FOLDER} more` : '';
      return [`- ${folder} (${files.slice(0, NAMES_PER_FOLDER).join(', ')}${more})`];
    });
  const cut = rows.length > MAX_FOLDERS ? [`... and ${rows.length - MAX_FOLDERS} more`] : [];
  return { text: [...rows.slice(0, MAX_FOLDERS), ...cut].join('\n'), places };
}
