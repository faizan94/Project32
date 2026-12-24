import type { ELK, ElkNode } from 'elkjs/lib/elk-api.js';
import type { Point } from '@p32/core';

export interface LayoutInput {
  boxes: { id: string; width: number; height: number }[];
  lines: { from: string; to: string }[];
}
export interface LayoutResult {
  positions: Record<string, Point>;
  /** The points a line goes through, around the boxes. The key comes from routeKey. */
  routes: Record<string, Point[]>;
}
export type Layout = (input: LayoutInput) => Promise<LayoutResult>;

export const routeKey = (from: string, to: string): string => `${from}->${to}`;

// Fixed options and sorted input give the same picture every time.
const OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.aspectRatio': '1.5',
  'elk.randomSeed': '1',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.nodeNode': '40',
  'elk.spacing.edgeNode': '18',
  'elk.spacing.edgeEdge': '12',
  'elk.spacing.componentComponent': '48',
  'elk.layered.spacing.nodeNodeBetweenLayers': '72',
  'elk.layered.spacing.edgeNodeBetweenLayers': '20',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.wrapping.strategy': 'OFF',
};

const rounded = ({ x, y }: Point): Point => ({ x: Math.round(x), y: Math.round(y) });
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Our interface to the layout library. Only this file and layoutWorker.ts know elkjs. */
export function createLayout(elk: Pick<ELK, 'layout'>): Layout {
  return async ({ boxes, lines }) => {
    const pairs = new Map(lines.map(({ from, to }) => [routeKey(from, to), { from, to }]));
    const graph: ElkNode = {
      id: 'view',
      layoutOptions: OPTIONS,
      children: boxes
        .map(({ id, width, height }) => ({ id, width, height }))
        .toSorted((a, b) => compare(a.id, b.id)),
      edges: [...pairs]
        .toSorted(([a], [b]) => compare(a, b))
        .map(([id, { from, to }]) => ({ id, sources: [from], targets: [to] })),
    };
    const result = await elk.layout(graph);
    return {
      positions: Object.fromEntries(
        (result.children ?? []).map(({ id, x = 0, y = 0 }) => [id, rounded({ x, y })]),
      ),
      routes: Object.fromEntries(
        (result.edges ?? []).flatMap(({ id, sections }) => {
          const section = sections?.[0];
          if (!section) return [];
          const { startPoint, bendPoints = [], endPoint } = section;
          return [[id, [startPoint, ...bendPoints, endPoint].map(rounded)]];
        }),
      ),
    };
  };
}
