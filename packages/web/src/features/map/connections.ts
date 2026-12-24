import {
  ancestors,
  type Box,
  filesUnder,
  type Line,
  type MapDoc,
  type MapIndex,
  type MapView,
} from '@p32/core';
import type { LineEnds } from '../../state/lines.ts';
import type { Workspace } from '../../state/workspace.ts';

export interface Connection {
  box: Box;
  /** How many lines in the code or drawn by hand stand behind it. */
  count: number;
}
export interface Connections {
  uses: Connection[];
  usedBy: Connection[];
}

/** Between parts the lines are already rolled up. */
function betweenParts({ index, partsView }: PartsMap, id: string): Connections {
  const { lines } = partsView;
  const named = (other: string, count: number): Connection[] => {
    const box = index.byId.get(other);
    return box ? [{ box, count }] : [];
  };
  return {
    uses: lines.flatMap((line) => (line.from === id ? named(line.to, line.weight) : [])),
    usedBy: lines.flatMap((line) => (line.to === id ? named(line.from, line.weight) : [])),
  };
}

type PartsMap = Pick<Workspace, 'map' | 'index' | 'partsView'>;

/**
 * What a box uses and what uses it, anywhere in the map. For a file these are files. For a folder
 * they are the largest boxes that do not hold the folder itself, so the list stays short.
 */
export function connectionsOf(workspace: PartsMap, id: string): Connections {
  const { map, index } = workspace;
  if (index.byId.get(id)?.kind === 'part') return betweenParts(workspace, id);
  const inside = new Set([id, ...filesUnder(index, id).map((box) => box.id)]);
  const above = new Set(ancestors(index, id).map((box) => box.id));
  const isFile = index.byId.get(id)?.kind === 'file';
  const nameFor = (other: string): string => {
    if (isFile) return other;
    const chain = [...ancestors(index, other).map((box) => box.id), other];
    return chain.find((one) => !above.has(one)) ?? other;
  };
  const uses = new Map<string, number>();
  const usedBy = new Map<string, number>();
  const add = (counts: Map<string, number>, other: string) => {
    const name = nameFor(other);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  for (const line of map.lines) {
    const [from, to] = [inside.has(line.from), inside.has(line.to)];
    if (from && !to) add(uses, line.to);
    if (to && !from) add(usedBy, line.from);
  }
  const listed = (counts: Map<string, number>): Connection[] =>
    [...counts]
      .flatMap(([other, count]) => {
        const box = index.byId.get(other);
        return box ? [{ box, count }] : [];
      })
      .toSorted((a, b) => b.count - a.count || (a.box.id < b.box.id ? -1 : 1));
  return { uses: listed(uses), usedBy: listed(usedBy) };
}

export interface Outside {
  uses: number;
  usedBy: number;
}

/** For each box on the map, how many files that are not on the map it uses and is used by. */
export function outsideOf(map: MapDoc, index: MapIndex, view: MapView): Map<string, Outside> {
  const shown = new Set(view.boxes.map(({ id }) => id));
  const holders = new Map<string, string | null>();
  const holder = (id: string): string | null => {
    const known = holders.get(id);
    if (known !== undefined) return known;
    const parentId = index.byId.get(id)?.parentId ?? null;
    const found = shown.has(id) ? id : parentId === null ? null : holder(parentId);
    holders.set(id, found);
    return found;
  };
  const found = new Map<string, { uses: Set<string>; usedBy: Set<string> }>();
  const add = (id: string, way: 'uses' | 'usedBy', other: string) => {
    const sets = found.get(id) ?? { uses: new Set(), usedBy: new Set() };
    sets[way].add(other);
    found.set(id, sets);
  };
  for (const line of map.lines) {
    const [from, to] = [holder(line.from), holder(line.to)];
    if (from && !to) add(from, 'uses', line.to);
    if (to && !from) add(to, 'usedBy', line.from);
  }
  return new Map(
    [...found].map(([id, { uses, usedBy }]) => [id, { uses: uses.size, usedBy: usedBy.size }]),
  );
}

/** The real lines a drawn line stands for: those between anything inside its two ends. */
export function underlyingLines(map: MapDoc, index: MapIndex, ends: LineEnds): Line[] {
  const inside = (id: string) => new Set([id, ...filesUnder(index, id).map((box) => box.id)]);
  const from = inside(ends.from);
  const to = inside(ends.to);
  return map.lines.filter(
    (line) => line.kind === ends.kind && from.has(line.from) && to.has(line.to),
  );
}
