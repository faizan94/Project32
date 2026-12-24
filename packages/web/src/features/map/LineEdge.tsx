import type { Point } from '@p32/core';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
  Position,
  useInternalNode,
  useNodes,
} from '@xyflow/react';
import clsx from 'clsx';
import { memo } from 'react';
import { type BoxNode, isBox, type LineEdge, lineWidth, type MapNode, rectOf } from './flow.ts';
import { type Anchor, anchors, type Rect } from './geometry.ts';
import { curvePoints, endOf, freeSpot, roundedPath } from './route.ts';

const sides = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};
const ARROW = 5;

export const LineEdgeView = memo(function LineEdgeView({
  source,
  target,
  data,
  selected,
}: EdgeProps<LineEdge>) {
  const from = useInternalNode<BoxNode>(source);
  const to = useInternalNode<BoxNode>(target);
  if (!from || !to || !data) return null;
  const { line, dim } = data;
  const { path, end, points } = shape(from, to, data);
  const text = line.kind === 'link' ? line.reason : selected ? `${line.weight}` : undefined;
  return (
    <g
      className={clsx(
        'line',
        `line-${line.kind}`,
        line.change && `line-${line.change}`,
        selected && 'line-selected',
        dim && 'line-dim',
      )}
    >
      <BaseEdge path={path} interactionWidth={18} style={{ strokeWidth: lineWidth(line.weight) }} />
      <path className="line-arrow" d={arrow(end)} />
      {text && <LineLabel text={text} points={points} dim={dim} />}
    </g>
  );
});

/** About the size of a label. The text is cut at the largest width. */
const labelSize = (text: string) => ({ width: Math.min(176, text.length * 7 + 18), height: 22 });

/** Sits on a free part of the line. Without one it is left out: the inspector has the text too. */
function LineLabel({ text, points, dim }: { text: string; points: Point[]; dim: boolean }) {
  const boxes = useNodes<MapNode>().filter(isBox).map(rectOf);
  const spot = freeSpot(points, labelSize(text), boxes);
  if (!spot) return null;
  return (
    <EdgeLabelRenderer>
      <div
        style={{ transform: `translate(-50%, -50%) translate(${spot.x}px, ${spot.y}px)` }}
        className={clsx(
          'pointer-events-none absolute max-w-44 truncate rounded-full border border-edge bg-surface px-2 py-0.5 text-tiny text-soft',
          dim && 'opacity-30',
        )}
      >
        {text}
      </div>
    </EdgeLabelRenderer>
  );
}

type Placed = NonNullable<ReturnType<typeof useInternalNode<BoxNode>>>;

const isAt = ({ internals }: Placed, { x, y }: Point): boolean =>
  internals.positionAbsolute.x === x && internals.positionAbsolute.y === y;

/** The layout's route around the boxes, or a plain curve once the person moved one of them. */
function shape(
  from: Placed,
  to: Placed,
  { route, slots }: NonNullable<LineEdge['data']>,
): { path: string; end: Anchor; points: Point[] } {
  const routeEnd = route && endOf(route.points);
  if (route && routeEnd && isAt(from, route.from) && isAt(to, route.to))
    return { path: roundedPath(route.points), end: routeEnd, points: route.points };
  const [start, end] = anchors(placedRect(from), placedRect(to), slots);
  const [path] = getBezierPath({
    sourceX: start.x,
    sourceY: start.y,
    sourcePosition: sides[start.side],
    targetX: end.x,
    targetY: end.y,
    targetPosition: sides[end.side],
  });
  return { path, end, points: curvePoints(controls(path)) };
}

/** The four points of a curve, read from "Mx,y Cx,y x,y x,y". */
function controls(path: string): [Point, Point, Point, Point] {
  const numbers = path.match(/-?\d+(\.\d+)?(e-?\d+)?/g)?.map(Number) ?? [];
  const at = (i: number): Point => ({ x: numbers[2 * i] ?? 0, y: numbers[2 * i + 1] ?? 0 });
  return [at(0), at(1), at(2), at(3)];
}

const placedRect = ({ internals, data }: Placed): Rect =>
  rectOf({ position: internals.positionAbsolute, data });

/** A small triangle that points into the box. */
function arrow({ x, y, side }: Anchor): string {
  const [dx, dy] = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[side] as [
    number,
    number,
  ];
  const back = { x: x + dx * ARROW * 1.6, y: y + dy * ARROW * 1.6 };
  return `M${x},${y} L${back.x + dy * ARROW},${back.y + dx * ARROW} L${back.x - dy * ARROW},${back.y - dx * ARROW} Z`;
}
