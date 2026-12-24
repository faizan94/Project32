import type { Box, BoxChange, MapDiff, Point, ViewLine } from '@p32/core';
import type { Edge, Node } from '@xyflow/react';
import type { Mark, Marks } from '../../plugins/types.ts';
import type { Selection } from '../../state/place.ts';
import type { FloorView, Section } from './codeFloor.ts';
import type { Outside } from './connections.ts';
import type { Rect } from './geometry.ts';
import { type LayoutInput, type LayoutResult, routeKey } from './layout.ts';
import { type BoxRect, separate } from './placing.ts';
import type { Shape } from './shape.ts';
import { type Slots, spreadLines } from './slots.ts';

interface BoxData extends Record<string, unknown> {
  box: Box;
  change?: BoxChange;
  marks: Mark[];
  /** Not what the person points out now. */
  dim: boolean;
  /** Pointed out now. */
  lit: boolean;
  /** Pointed out for a failed example. */
  failed: boolean;
  /** The AI wrote the summary. */
  isAiText: boolean;
  /** Where a file is inside its frame. */
  folder: string;
  /** Files that are not on the map which it uses, or which use it. */
  outside?: Outside;
  /** A sentence below the summary. */
  note?: string;
}
export type BoxNode = Node<BoxData, 'box'>;
export type FrameNode = Node<{ section: Section }, 'frame'>;
export type MapNode = BoxNode | FrameNode;
export const isBox = (node: MapNode): node is BoxNode => node.type === 'box';

/** The path the layout found. It only holds while both boxes are where the layout put them. */
interface Route {
  points: Point[];
  from: Point;
  to: Point;
}
export type LineEdge = Edge<{ line: ViewLine; dim: boolean; slots: Slots; route?: Route }, 'line'>;

const BOX_WIDTH = 256;
const BOX_HEIGHT = 76;
const SUMMARY_HEIGHT = 36;
const NOTE_LINE = 19;
/** A note gets two to four lines, by its length, so the names in it can be read. */
const noteHeight = (note: string): number =>
  NOTE_LINE * Math.min(4, Math.max(2, Math.ceil(note.length / 28)));
const boxHeight = (box: Box, note?: string): number =>
  BOX_HEIGHT + (box.summary ? SUMMARY_HEIGHT : 0) + (note ? noteHeight(note) : 0);
export const rectOf = ({
  position,
  data,
}: {
  position: Point;
  data: Pick<BoxData, 'box' | 'note'>;
}): Rect => ({
  ...position,
  width: BOX_WIDTH,
  height: boxHeight(data.box, data.note),
});

const isParts = ({ boxes }: FloorView): boolean => boxes[0]?.kind === 'part';

/**
 * Lines a person drew do not move boxes. Lines a change takes away do not move parts, so the
 * parts stand at the same place with the change and without it.
 */
const isLaidOut = (line: ViewLine, view: FloorView): boolean =>
  line.kind === 'import' && !(line.change === 'removed' && isParts(view));

export const layoutInput = (view: FloorView, shape: Shape): LayoutInput => ({
  shape: isParts(view) ? 'parts' : shape,
  boxes: view.boxes.map((box) => {
    const frame = view.frames?.files[box.id]?.sectionId;
    return {
      id: box.id,
      width: BOX_WIDTH,
      height: boxHeight(box, view.notes?.[box.id]),
      ...(frame ? { frame } : {}),
    };
  }),
  // Lines do not move files that are in frames.
  lines: view.frames ? [] : view.lines.filter((line) => isLaidOut(line, view)),
  ...(view.frames ? { frames: view.frames.sections.map(({ id }) => id) } : {}),
});

/** Thicker for more imports, but slowly, so a heavy line does not cover the map. */
export const lineWidth = (weight: number): number =>
  Math.min(3, 1.25 + Math.log2(Math.max(1, weight)) * 0.3);

interface FlowInput {
  view: FloorView;
  /** Where the layout put the boxes. */
  automatic: Record<string, Point>;
  /** Where the person put them. These win. */
  saved: Record<string, Point>;
  marks: Marks[];
  selection: Selection | null;
  diff?: MapDiff | undefined;
  /** Ids of boxes whose text the AI wrote. */
  aiTexts?: ReadonlySet<string>;
  outside?: ReadonlyMap<string, Outside>;
}

const dataOf = (view: FloorView, box: Box): Pick<BoxData, 'box' | 'note'> => {
  const note = view.notes?.[box.id];
  return note ? { box, note } : { box };
};

/** The boxes to point out. null when there are none, so nothing is dimmed. */
function litBoxes(marks: Marks[]): Set<string> | null {
  const ids = new Set(marks.flatMap((entry) => entry.highlight ?? []));
  return ids.size > 0 ? ids : null;
}

/** Boxes the person placed keep their spot. A box that lies on one of them makes room. */
function placeBoxes({ view, automatic, saved }: Pick<FlowInput, 'view' | 'automatic' | 'saved'>) {
  const rects = view.boxes
    .toSorted((a, b) => (a.id < b.id ? -1 : 1))
    .flatMap((box): BoxRect[] => {
      const position = saved[box.id] ?? automatic[box.id];
      // The layout for a new box can still be on its way.
      return position ? [{ id: box.id, ...rectOf({ position, data: dataOf(view, box) }) }] : [];
    });
  const isSaved = ({ id }: BoxRect) => id in saved;
  return separate([...rects.filter(isSaved), ...rects.filter((rect) => !isSaved(rect))]);
}

export function toNodes({
  view,
  automatic,
  saved,
  marks,
  selection,
  diff,
  aiTexts,
  outside: outsides,
}: FlowInput): BoxNode[] {
  const lit = litBoxes(marks);
  const failed = new Set(marks.flatMap((entry) => entry.failed ?? []));
  const places = placeBoxes({ view, automatic, saved });
  return view.boxes.flatMap((box): BoxNode[] => {
    const position = places[box.id];
    if (!position) return [];
    const change = diff?.boxes[box.id];
    const selected = selection?.kind === 'box' && selection.id === box.id;
    // Between many files only the selected one shows it, just as with lines.
    const outside = view.frames && !selected ? undefined : outsides?.get(box.id);
    const data = dataOf(view, box);
    return [
      {
        id: box.id,
        type: 'box',
        position,
        width: BOX_WIDTH,
        height: boxHeight(box, data.note),
        selected,
        data: {
          ...data,
          marks: marks.flatMap((entry) => entry.signs[box.id] ?? []),
          dim: lit !== null && !lit.has(box.id),
          lit: lit?.has(box.id) ?? false,
          failed: failed.has(box.id),
          isAiText: aiTexts?.has(box.id) ?? false,
          folder: view.frames?.files[box.id]?.folder ?? '',
          ...(change ? { change } : {}),
          ...(outside ? { outside } : {}),
        },
      },
    ];
  });
}

/** Frames lie behind the boxes. Only their title can be clicked. */
export function toFrames(view: FloorView, layout: LayoutResult): FrameNode[] {
  return (view.frames?.sections ?? []).flatMap((section): FrameNode[] => {
    const rect = layout.frames[section.id];
    if (!rect) return [];
    const { x, y, width, height } = rect;
    return [
      {
        id: `frame ${section.id}`,
        type: 'frame',
        position: { x, y },
        width,
        height,
        zIndex: -1,
        draggable: false,
        selectable: false,
        focusable: false,
        connectable: false,
        style: { pointerEvents: 'none' },
        data: { section },
      },
    ];
  });
}

interface EdgeInput extends Pick<FlowInput, 'view' | 'selection' | 'marks'> {
  nodes: BoxNode[];
  layout: LayoutResult;
}

export function toEdges({ view, selection, marks, nodes, layout }: EdgeInput): LineEdge[] {
  const boxId =
    selection?.kind === 'box' && view.boxes.some((box) => box.id === selection.id)
      ? selection.id
      : null;
  const isNear = (line: ViewLine) => line.from === boxId || line.to === boxId;
  const isPicked = (line: ViewLine) => selection?.kind === 'line' && selection.id === line.id;
  // Between many files only the lines the person asks for are drawn.
  const isAsked = (line: ViewLine) =>
    !view.frames || line.kind === 'link' || isNear(line) || isPicked(line);
  const lit = litBoxes(marks);
  const isDrawn = (line: ViewLine) =>
    lit ? lit.has(line.from) && lit.has(line.to) : isAsked(line);
  const lines = view.lines.filter(isDrawn);
  const slots = spreadLines(lines, new Map(nodes.map((node) => [node.id, rectOf(node)])));
  return lines.map((line) => {
    const selected = isPicked(line);
    const near = isNear(line);
    const points = isLaidOut(line, view) && layout.routes[routeKey(line.from, line.to)];
    const from = layout.positions[line.from];
    const to = layout.positions[line.to];
    return {
      id: line.id,
      type: 'line',
      source: line.from,
      target: line.to,
      selected,
      zIndex: selected || near ? 1 : 0,
      data: {
        line,
        dim: boxId !== null && !near && !lit,
        slots: slots.get(line.id) ?? { from: 0.5, to: 0.5 },
        ...(points && from && to ? { route: { points, from, to } } : {}),
      },
    };
  });
}
