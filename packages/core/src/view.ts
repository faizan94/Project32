import type { Box, Line, LineKind, MapDoc } from './map.ts';
import { lineId, ROOT_ID } from './map.ts';
import type { Overlay } from './overlay.ts';

/** Fast lookups over a map. Build once, reuse. */
export interface MapIndex {
  byId: Map<string, Box>;
  children: Map<string, Box[]>;
}

export function indexMap(map: MapDoc): MapIndex {
  const byId = new Map<string, Box>();
  const children = new Map<string, Box[]>();
  for (const box of map.boxes) byId.set(box.id, box);
  for (const box of map.boxes) {
    if (box.parentId === null) continue;
    const list = children.get(box.parentId) ?? [];
    list.push(box);
    children.set(box.parentId, list);
  }
  return { byId, children };
}

/** The boxes above a box, from the top down. The box itself is not included. */
export function ancestors(index: MapIndex, id: string): Box[] {
  const chain: Box[] = [];
  let parentId = index.byId.get(id)?.parentId ?? null;
  while (parentId !== null) {
    const parent = index.byId.get(parentId);
    if (!parent) break;
    chain.unshift(parent);
    parentId = parent.parentId;
  }
  return chain;
}

/** All file boxes inside a box. A file box returns itself. */
export function filesUnder(index: MapIndex, id: string): Box[] {
  const box = index.byId.get(id);
  if (!box) return [];
  if (box.kind === 'file') return [box];
  return (index.children.get(id) ?? []).flatMap((child) => filesUnder(index, child.id));
}

/** True when a is b, or one sits inside the other. */
export function related(index: MapIndex, a: string, b: string): boolean {
  if (a === b) return true;
  return (
    ancestors(index, a).some((box) => box.id === b) ||
    ancestors(index, b).some((box) => box.id === a)
  );
}

export type LineChange = 'added' | 'removed' | 'changed';
/** A line as drawn in one view. It may stand for many lines between deeper boxes. */
export type ViewLine = Line & { change?: LineChange };

export interface MapView {
  boxes: Box[];
  lines: ViewLine[];
}

/**
 * What to draw for one level of the map: the boxes directly inside parentId,
 * and the lines between them. Lines between deeper boxes are rolled up.
 * lineStatus marks which underlying lines were added or removed (from a MapDiff).
 */
export function viewAt(
  map: MapDoc,
  parentId: string = ROOT_ID,
  lineStatus: Record<string, 'added' | 'removed'> = {},
): MapView {
  const index = indexMap(map);
  const boxes = index.children.get(parentId) ?? [];
  const inView = new Set(boxes.map((box) => box.id));

  // Find which box in this view holds a deeper box.
  const holderCache = new Map<string, string | null>();
  const holder = (id: string): string | null => {
    const cached = holderCache.get(id);
    if (cached !== undefined) return cached;
    let current: string | null = id;
    let found: string | null = null;
    while (current !== null) {
      if (inView.has(current)) {
        found = current;
        break;
      }
      current = index.byId.get(current)?.parentId ?? null;
    }
    holderCache.set(id, found);
    return found;
  };

  interface Bundle {
    from: string;
    to: string;
    kind: LineKind;
    weight: number;
    reason?: string;
    added: number;
    removed: number;
    count: number;
  }
  const bundles = new Map<string, Bundle>();
  for (const line of map.lines) {
    const from = holder(line.from);
    const to = holder(line.to);
    if (!from || !to || from === to) continue;
    const id = lineId(from, to, line.kind);
    const bundle = bundles.get(id) ?? {
      from,
      to,
      kind: line.kind,
      weight: 0,
      added: 0,
      removed: 0,
      count: 0,
    };
    bundle.weight += line.weight;
    bundle.count += 1;
    if (line.reason) bundle.reason = line.reason;
    const status = lineStatus[line.id];
    if (status === 'added') bundle.added += 1;
    if (status === 'removed') bundle.removed += 1;
    bundles.set(id, bundle);
  }

  const lines: ViewLine[] = [...bundles.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, b]) => {
      const line: ViewLine = { id, from: b.from, to: b.to, kind: b.kind, weight: b.weight };
      if (b.reason) line.reason = b.reason;
      if (b.added === b.count) line.change = 'added';
      else if (b.removed === b.count) line.change = 'removed';
      else if (b.added + b.removed > 0) line.change = 'changed';
      return line;
    });
  return { boxes, lines };
}

/** The business floor: goals and the lines between them. */
export function businessView(map: MapDoc): MapView {
  const boxes = map.boxes.filter((box) => box.floor === 'business');
  const ids = new Set(boxes.map((box) => box.id));
  const lines = map.lines.filter((l) => l.kind === 'link' && ids.has(l.from) && ids.has(l.to));
  return { boxes, lines };
}

/** Box ids a goal points to with 'realizes' lines. */
export function realizedBy(map: MapDoc, goalId: string): string[] {
  return map.lines.filter((l) => l.kind === 'realizes' && l.from === goalId).map((l) => l.to);
}

/** Goals that a box, or anything above or below it, carries out. */
export function goalsFor(map: MapDoc, index: MapIndex, boxId: string): Box[] {
  const goalIds = new Set(
    map.lines
      .filter((l) => l.kind === 'realizes' && related(index, l.to, boxId))
      .map((l) => l.from),
  );
  return map.boxes.filter((box) => goalIds.has(box.id));
}

/** Puts the person's layer on top of a read map. Lines with a missing end are dropped. */
export function applyOverlay(map: MapDoc, overlay: Overlay): MapDoc {
  const boxes = [
    ...map.boxes.map((box) => ({
      ...box,
      title: overlay.titles[box.id] ?? box.title,
      summary: overlay.summaries[box.id] ?? box.summary,
    })),
    ...overlay.goals,
  ];
  const ids = new Set(boxes.map((box) => box.id));
  const links = overlay.links.filter((l) => ids.has(l.from) && ids.has(l.to));
  return { schema: 1, boxes, lines: [...map.lines, ...links] };
}
