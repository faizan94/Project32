import type { ELK, ElkNode } from 'elkjs/lib/elk-api.js';
import type { Point } from '@p32/core';
import type { Rect } from './geometry.ts';
import type { Shape } from './shape.ts';

export interface LayoutInput {
  /** frame: the frame a box is in. Either every box has one, or none. */
  boxes: { id: string; width: number; height: number; frame?: string }[];
  lines: { from: string; to: string }[];
  /** Frames in the order they are shown. Boxes in frames keep their order too. */
  frames?: string[];
  shape: Shape | 'parts';
}
export interface LayoutResult {
  positions: Record<string, Point>;
  /** The points a line goes through, around the boxes. The key comes from routeKey. */
  routes: Record<string, Point[]>;
  frames: Record<string, Rect>;
}
export type Layout = (input: LayoutInput) => Promise<LayoutResult>;

export const routeKey = (from: string, to: string): string => `${from}->${to}`;

/** A usual map area of each shape. The layout that is shown largest in it wins. */
const ROOM: Record<LayoutInput['shape'], { width: number; height: number }> = {
  wide: { width: 1240, height: 740 },
  // Parts stand at the same places in every window, so this fits a small one too.
  parts: { width: 900, height: 700 },
  square: { width: 640, height: 640 },
  tall: { width: 500, height: 800 },
};
const aspect = (shape: LayoutInput['shape']): string =>
  String(ROOM[shape].width / ROOM[shape].height);

/** The map is not zoomed in further than this, so a smaller layout gains nothing. */
const LARGEST = 1.1;
// Fixed options and sorted input give the same picture every time.
const OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.randomSeed': '1',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.nodeNode': '40',
  'elk.spacing.edgeNode': '18',
  'elk.spacing.edgeEdge': '12',
  'elk.spacing.componentComponent': '48',
  'elk.layered.spacing.nodeNodeBetweenLayers': '48',
  'elk.layered.spacing.edgeNodeBetweenLayers': '16',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '10',
};
const DOWN = { 'elk.direction': 'DOWN' };
const RIGHT = { 'elk.direction': 'RIGHT' };
const COMPACT = { 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX' };
const STRAIGHT = { 'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF' };
/** Breaks a long chain into rows. */
const WRAPPED = { 'elk.layered.wrapping.strategy': 'MULTI_EDGE' };

/**
 * The ways a graph can be drawn. The size on screen times ease decides, and the first wins a tie.
 * Rows that wrap have long lines back to the start, so they must be a lot larger to win.
 */
const WAYS = [
  { ease: 1, options: { ...DOWN, ...STRAIGHT } },
  { ease: 0.97, options: { ...DOWN, ...COMPACT } },
  { ease: 0.9, options: { ...RIGHT, ...STRAIGHT } },
  { ease: 0.75, options: { ...DOWN, ...STRAIGHT, ...WRAPPED } },
  { ease: 0.75, options: { ...RIGHT, ...STRAIGHT, ...WRAPPED } },
];

/** Without lines there is no direction, so boxes are packed in rows. */
const ROWS = {
  'elk.algorithm': 'rectpacking',
  'elk.spacing.nodeNode': '40',
  'elk.padding': '[top=12,left=12,bottom=12,right=12]',
};
const FRAMES = { ...ROWS, 'elk.spacing.nodeNode': '28' };
/** Room for the name of the folder and its number of files. */
export const FRAME_TITLE = 62;
const IN_FRAME = {
  ...ROWS,
  'elk.spacing.nodeNode': '14',
  'elk.padding': `[top=${FRAME_TITLE},left=14,bottom=14,right=14]`,
};
/** All that decides a layout besides its input. A kept layout made by other rules is not used. */
export const RULES = JSON.stringify([ROOM, LARGEST, WAYS, OPTIONS, ROWS, FRAMES, IN_FRAME]);

const rounded = ({ x, y }: Point): Point => ({ x: Math.round(x), y: Math.round(y) });
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Our interface to the layout library. Only this file and layoutWorker.ts know elkjs. */
export function createLayout(elk: Pick<ELK, 'layout'>): Layout {
  return async (input) => {
    if (input.frames) return readFrames(await elk.layout(framesGraph(input, input.frames)));
    const { graph, isJoined } = toGraph(input);
    const ways = isJoined
      ? WAYS.map(({ ease, options }) => ({ ease, options: { ...OPTIONS, ...options } }))
      : [{ ease: 1, options: ROWS }];
    const drawn = await Promise.all(
      ways.map(async ({ ease, options }) => {
        const layoutOptions = { ...options, 'elk.aspectRatio': aspect(input.shape) };
        const result = await elk.layout({ ...structuredClone(graph), layoutOptions });
        return { result, score: sizeOnScreen(result, input.shape) * ease };
      }),
    );
    const { result: best } = drawn.reduce((found, next) =>
      next.score > found.score ? next : found,
    );
    return { ...readPlaces(best), routes: readRoutes(best), frames: {} };
  };
}

function toGraph({ boxes, lines }: LayoutInput): { graph: ElkNode; isJoined: boolean } {
  const pairs = new Map(lines.map(({ from, to }) => [routeKey(from, to), { from, to }]));
  const graph = {
    id: 'view',
    children: boxes
      .map(({ id, width, height }) => ({ id, width, height }))
      .toSorted((a, b) => compare(a.id, b.id)),
    edges: [...pairs]
      .toSorted(([a], [b]) => compare(a, b))
      .map(([id, { from, to }]) => ({ id, sources: [from], targets: [to] })),
  };
  return { graph, isJoined: pairs.size > 0 };
}

/** How large the drawing is shown when it is fitted into a usual map area. */
function sizeOnScreen({ width = 1, height = 1 }: ElkNode, shape: LayoutInput['shape']): number {
  const room = ROOM[shape];
  return Math.min(LARGEST, room.width / width, room.height / height);
}

const readPlaces = ({ children = [] }: ElkNode): Pick<LayoutResult, 'positions'> => ({
  positions: Object.fromEntries(children.map(({ id, x = 0, y = 0 }) => [id, rounded({ x, y })])),
});

const readRoutes = ({ edges = [] }: ElkNode): LayoutResult['routes'] =>
  Object.fromEntries(
    edges.flatMap(({ id, sections }) => {
      const section = sections?.[0];
      if (!section) return [];
      const { startPoint, bendPoints = [], endPoint } = section;
      return [[id, [startPoint, ...bendPoints, endPoint].map(rounded)]];
    }),
  );

function framesGraph({ boxes, shape }: LayoutInput, frames: string[]): ElkNode {
  const inFrame = Map.groupBy(boxes, ({ frame }) => frame);
  return {
    id: 'view',
    layoutOptions: { ...FRAMES, 'elk.aspectRatio': aspect(shape) },
    children: frames.map((id) => ({
      id: `frame ${id}`,
      layoutOptions: { ...IN_FRAME, 'elk.aspectRatio': '1.3' },
      children: (inFrame.get(id) ?? []).map(({ id: boxId, width, height }) => ({
        id: boxId,
        width,
        height,
      })),
    })),
  };
}

/** Places inside a frame are counted from the corner of the frame. */
function readFrames({ children: frames = [] }: ElkNode): LayoutResult {
  const result: LayoutResult = { positions: {}, routes: {}, frames: {} };
  for (const { id, x = 0, y = 0, width = 0, height = 0, children = [] } of frames) {
    result.frames[id.slice('frame '.length)] = { ...rounded({ x, y }), width, height };
    for (const box of children)
      result.positions[box.id] = rounded({ x: x + (box.x ?? 0), y: y + (box.y ?? 0) });
  }
  return result;
}
