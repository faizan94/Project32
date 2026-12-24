import type { Point } from '@p32/core';
import {
  BaseEdge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
  Position,
  useInternalNode,
} from '@xyflow/react';
import clsx from 'clsx';
import { memo } from 'react';
import { type BoxNode, type LineEdge, lineWidth, rectOf } from './flow.ts';
import { type Anchor, anchors, type Rect } from './geometry.ts';
import { endOf, middleOf, roundedPath } from './route.ts';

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
  const { path, end, label } = shape(from, to, data);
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
      {text && (
        <EdgeLabelRenderer>
          <div
            style={{ transform: `translate(-50%, -50%) translate(${label.x}px, ${label.y}px)` }}
            className={clsx(
              'pointer-events-none absolute max-w-44 truncate rounded-full border border-edge bg-surface px-2 py-0.5 text-[11px] text-soft',
              dim && 'opacity-30',
            )}
          >
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
});

type Placed = NonNullable<ReturnType<typeof useInternalNode<BoxNode>>>;

const isAt = ({ internals }: Placed, { x, y }: Point): boolean =>
  internals.positionAbsolute.x === x && internals.positionAbsolute.y === y;

/** The layout's route around the boxes, or a plain curve once the person moved one of them. */
function shape(
  from: Placed,
  to: Placed,
  { route, slots }: NonNullable<LineEdge['data']>,
): { path: string; end: Anchor; label: Point } {
  const routeEnd = route && endOf(route.points);
  if (route && routeEnd && isAt(from, route.from) && isAt(to, route.to))
    return { path: roundedPath(route.points), end: routeEnd, label: middleOf(route.points) };
  const [start, end] = anchors(placedRect(from), placedRect(to), slots);
  const [path, x, y] = getBezierPath({
    sourceX: start.x,
    sourceY: start.y,
    sourcePosition: sides[start.side],
    targetX: end.x,
    targetY: end.y,
    targetPosition: sides[end.side],
  });
  return { path, end, label: { x, y } };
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
