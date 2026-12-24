import type { Box, BoxChange, MapDiff, MapView, Point, ViewLine } from '@p32/core';
import type { Edge, Node } from '@xyflow/react';
import type { Mark, Marks } from '../../plugins/types.ts';
import type { Selection } from '../../state/place.ts';
import type { Rect } from './geometry.ts';
import { type LayoutInput, type LayoutResult, routeKey } from './layout.ts';
import { type BoxRect, separate } from './placing.ts';
import { type Slots, spreadLines } from './slots.ts';

export type BoxNode = Node<{ box: Box; change?: BoxChange; marks: Mark[]; dim: boolean }, 'box'>;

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
/** Goals are sentences, so their title gets a second line. */
const SECOND_TITLE_LINE = 20;
export const boxHeight = (box: Box): number =>
  BOX_HEIGHT + (box.summary ? SUMMARY_HEIGHT : 0) + (box.kind === 'goal' ? SECOND_TITLE_LINE : 0);
export const rectOf = ({ position, data }: { position: Point; data: { box: Box } }): Rect => ({
  ...position,
  width: BOX_WIDTH,
  height: boxHeight(data.box),
});

/** Lines the person draws do not move boxes, except between goals, which have no other lines. */
const isLaidOut = (line: ViewLine, view: MapView): boolean =>
  line.kind === 'import' || view.boxes[0]?.kind === 'goal';

export const layoutInput = (view: MapView): LayoutInput => ({
  boxes: view.boxes.map((box) => ({ id: box.id, width: BOX_WIDTH, height: boxHeight(box) })),
  lines: view.lines.filter((line) => isLaidOut(line, view)),
});

/** Thicker for more imports, but slowly, so a heavy line does not cover the map. */
export const lineWidth = (weight: number): number =>
  Math.min(6, 1.25 + Math.log2(Math.max(1, weight)) * 0.75);

interface FlowInput {
  view: MapView;
  /** Where the layout put the boxes. */
  automatic: Record<string, Point>;
  /** Where the person put them. These win. */
  saved: Record<string, Point>;
  marks: Marks[];
  selection: Selection | null;
  diff?: MapDiff | undefined;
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

export function toNodes({ view, automatic, saved, marks, selection, diff }: FlowInput): BoxNode[] {
  const lists = marks.flatMap((entry) => entry.highlight ?? []);
  const highlighted = new Set(lists);
  const places = placeBoxes({ view, automatic, saved });
  return view.boxes.flatMap((box): BoxNode[] => {
    const position = places[box.id];
    if (!position) return [];
    const change = diff?.boxes[box.id];
    return [
      {
        id: box.id,
        type: 'box',
        position,
        width: BOX_WIDTH,
        height: boxHeight(box),
        selected: selection?.kind === 'box' && selection.id === box.id,
        data: {
          box,
          marks: marks.flatMap((entry) => entry.signs[box.id] ?? []),
          dim: highlighted.size > 0 && !highlighted.has(box.id),
          ...(change ? { change } : {}),
        },
      },
    ];
  });
}

interface EdgeInput extends Pick<FlowInput, 'view' | 'selection'> {
  nodes: BoxNode[];
  layout: LayoutResult;
}

export function toEdges({ view, selection, nodes, layout }: EdgeInput): LineEdge[] {
  const boxId =
    selection?.kind === 'box' && view.boxes.some((box) => box.id === selection.id)
      ? selection.id
      : null;
  const lines = view.lines.filter((line) => line.kind !== 'realizes');
  const slots = spreadLines(lines, new Map(nodes.map((node) => [node.id, rectOf(node)])));
  return lines.map((line) => {
    const selected = selection?.kind === 'line' && selection.id === line.id;
    const near = line.from === boxId || line.to === boxId;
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
        dim: boxId !== null && !near,
        slots: slots.get(line.id) ?? { from: 0.5, to: 0.5 },
        ...(points && from && to ? { route: { points, from, to } } : {}),
      },
    };
  });
}
