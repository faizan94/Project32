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

export interface BoxData extends Record<string, unknown> {
  box: Box;
  change?: BoxChange;
  marks: Mark[];
  /** Not what the person points out now. */
  dim: boolean;
  /** Not part of the change under review. */
  faded: boolean;
  /** The AI wrote the summary. */
  isAiText: boolean;
  /** Where a file is inside its frame. */
  folder: string;
  /** Files that are not on the map which it uses, or which use it. */
  outside?: Outside;
  /** For a goal, the names of the boxes that carry it out. */
  carriedBy?: string[];
}
export type BoxNode = Node<BoxData, 'box'>;
export type FrameNode = Node<{ section: Section }, 'frame'>;
export type MapNode = BoxNode | FrameNode;
export const isBox = (node: MapNode): node is BoxNode => node.type === 'box';

/** The path the layout found. It only holds while both boxes are where the layout put them. */
export interface Route {
  points: Point[];
  from: Point;
  to: Point;
}
export type LineEdge = Edge<{ line: ViewLine; dim: boolean; slots: Slots; route?: Route }, 'line'>;

export const BOX_WIDTH = 256;
const BOX_HEIGHT = 76;
const SUMMARY_HEIGHT = 36;
/** The title of a goal can take a second line, and below are the boxes that carry it out. */
const GOAL_HEIGHT = 56;
export const boxHeight = (box: Box): number =>
  BOX_HEIGHT + (box.summary ? SUMMARY_HEIGHT : 0) + (box.kind === 'goal' ? GOAL_HEIGHT : 0);
export const rectOf = ({ position, data }: { position: Point; data: { box: Box } }): Rect => ({
  ...position,
  width: BOX_WIDTH,
  height: boxHeight(data.box),
});

/** Lines the person draws do not move boxes, except between goals, which have no other lines. */
const isLaidOut = (line: ViewLine, view: FloorView): boolean =>
  line.kind === 'import' || view.boxes[0]?.kind === 'goal';

export const layoutInput = (view: FloorView, shape: Shape): LayoutInput => ({
  shape,
  boxes: view.boxes.map((box) => {
    const frame = view.frames?.files[box.id]?.sectionId;
    return { id: box.id, width: BOX_WIDTH, height: boxHeight(box), ...(frame ? { frame } : {}) };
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
  /** The boxes a review is about. The others fade. */
  bright?: ReadonlySet<string> | null;
  aiSummaries?: string[] | undefined;
  outside?: ReadonlyMap<string, Outside>;
  carriedBy?: ReadonlyMap<string, string[]>;
}

/** Boxes the person placed keep their spot. A box that lies on one of them makes room. */
function placeBoxes({ view, automatic, saved }: Pick<FlowInput, 'view' | 'automatic' | 'saved'>) {
  const rects = view.boxes
    .toSorted((a, b) => (a.id < b.id ? -1 : 1))
    .flatMap((box): BoxRect[] => {
      const position = saved[box.id] ?? automatic[box.id];
      // The layout for a new box can still be on its way.
      return position ? [{ id: box.id, ...rectOf({ position, data: { box } }) }] : [];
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
  bright = null,
  aiSummaries,
  outside: outsides,
  carriedBy: carriers,
}: FlowInput): BoxNode[] {
  const lists = marks.flatMap((entry) => entry.highlight ?? []);
  const highlighted = new Set(lists);
  const byAi = new Set(aiSummaries);
  const places = placeBoxes({ view, automatic, saved });
  return view.boxes.flatMap((box): BoxNode[] => {
    const position = places[box.id];
    if (!position) return [];
    const change = diff?.boxes[box.id];
    const selected = selection?.kind === 'box' && selection.id === box.id;
    // Between many files only the selected one shows it, just as with lines.
    const outside = view.frames && !selected ? undefined : outsides?.get(box.id);
    const carriedBy = carriers?.get(box.id);
    return [
      {
        id: box.id,
        type: 'box',
        position,
        width: BOX_WIDTH,
        height: boxHeight(box),
        selected,
        data: {
          box,
          marks: marks.flatMap((entry) => entry.signs[box.id] ?? []),
          dim: highlighted.size > 0 && !highlighted.has(box.id),
          faded: bright !== null && highlighted.size === 0 && !selected && !bright.has(box.id),
          isAiText: byAi.has(box.id),
          folder: view.frames?.files[box.id]?.folder ?? '',
          ...(change ? { change } : {}),
          ...(outside ? { outside } : {}),
          ...(carriedBy ? { carriedBy } : {}),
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

interface EdgeInput extends Pick<FlowInput, 'view' | 'selection' | 'bright'> {
  nodes: BoxNode[];
  layout: LayoutResult;
}

export function toEdges({ view, selection, nodes, layout, bright = null }: EdgeInput): LineEdge[] {
  const boxId =
    selection?.kind === 'box' && view.boxes.some((box) => box.id === selection.id)
      ? selection.id
      : null;
  const isNear = (line: ViewLine) => line.from === boxId || line.to === boxId;
  const isPicked = (line: ViewLine) => selection?.kind === 'line' && selection.id === line.id;
  // Between many files only the lines the person asks for are drawn.
  const isDrawn = (line: ViewLine) =>
    !view.frames || line.kind === 'link' || isNear(line) || isPicked(line);
  const lines = view.lines.filter((line) => line.kind !== 'realizes' && isDrawn(line));
  const slots = spreadLines(lines, new Map(nodes.map((node) => [node.id, rectOf(node)])));
  return lines.map((line) => {
    const selected = isPicked(line);
    const near = isNear(line);
    const isFaded = bright !== null && !(bright.has(line.from) && bright.has(line.to));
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
        dim: boxId !== null ? !near : isFaded && !selected,
        slots: slots.get(line.id) ?? { from: 0.5, to: 0.5 },
        ...(points && from && to ? { route: { points, from, to } } : {}),
      },
    };
  });
}
