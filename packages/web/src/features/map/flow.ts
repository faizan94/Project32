import type { Box, BoxChange, MapDiff, MapView, Point, ViewLine } from '@p32/core';
import type { Edge, Node } from '@xyflow/react';
import type { Mark, Marks } from '../../plugins/types.ts';
import type { Selection } from '../../state/place.ts';
import type { Rect } from './geometry.ts';
import { type LayoutInput, type LayoutResult, routeKey } from './layout.ts';
import { type Slots, spreadLines } from './slots.ts';

export type BoxNode = Node<{ box: Box; change?: BoxChange; marks: Mark[]; dim: boolean }, 'box'>;

/** The path the layout found. It only holds while both boxes are where the layout put them. */
export interface Route {
  points: Point[];
  from: Point;
  to: Point;
}
export type LineEdge = Edge<{ line: ViewLine; dim: boolean; slots: Slots; route?: Route }, 'line'>;

export const BOX_WIDTH = 248;
const BOX_HEIGHT = 74;
const SUMMARY_HEIGHT = 36;
/** Goals are sentences, so their title gets a second line. */
const SECOND_TITLE_LINE = 20;
export const boxHeight = (box: Box): number =>
  BOX_HEIGHT + (box.summary ? SUMMARY_HEIGHT : 0) + (box.kind === 'goal' ? SECOND_TITLE_LINE : 0);
export const rectOf = ({ position, data }: Pick<BoxNode, 'position' | 'data'>): Rect => ({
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
  /** Later ones win: automatic layout first, then what the person dragged. */
  positions: Record<string, Point>[];
  marks: Marks[];
  selection: Selection | null;
  diff?: MapDiff | undefined;
}

export function toNodes({ view, positions, marks, selection, diff }: FlowInput): BoxNode[] {
  const lists = marks.flatMap((entry) => entry.highlight ?? []);
  const highlighted = new Set(lists);
  return view.boxes.flatMap((box): BoxNode[] => {
    const position = positions.reduce<Point | undefined>(
      (found, layer) => layer[box.id] ?? found,
      undefined,
    );
    if (!position) return []; // the layout for a new box is still on its way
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
