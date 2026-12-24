import { type Box, lineId, type MapView, type ViewLine } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { layoutInput, lineWidth, toEdges, toNodes } from './flow.ts';

const box = (id: string): Box => ({
  id,
  floor: 'architecture',
  kind: 'group',
  parentId: null,
  title: id,
  summary: '',
  path: id,
  fileCount: 1,
  lineCount: 1,
});
const line = (from: string, to: string, kind: ViewLine['kind'] = 'import'): ViewLine => ({
  id: lineId(from, to, kind),
  from,
  to,
  kind,
  weight: 1,
});
const view: MapView = {
  boxes: [box('a'), box('b'), box('c')],
  lines: [line('a', 'b'), line('b', 'c', 'link')],
};
const auto = { a: { x: 0, y: 0 }, b: { x: 1, y: 1 } };

describe('flow', () => {
  it('makes room for a box the person placed', () => {
    const nodes = toNodes({
      view,
      automatic: { a: { x: 0, y: 0 }, b: { x: 400, y: 0 }, c: { x: 800, y: 0 } },
      saved: { c: { x: 10, y: 10 } },
      marks: [],
      selection: null,
    });
    const at = Object.fromEntries(nodes.map((node) => [node.id, node.position]));
    expect(at.c).toEqual({ x: 10, y: 10 });
    expect(at.b).toEqual({ x: 400, y: 0 });
    expect(at.a).not.toEqual({ x: 0, y: 0 });
  });
  it('lets saved positions win and waits for boxes without one', () => {
    const nodes = toNodes({
      view,
      automatic: auto,
      saved: { b: { x: 900, y: 9 } },
      marks: [],
      selection: null,
    });
    expect(nodes.map((node) => [node.id, node.position.x])).toEqual([
      ['a', 0],
      ['b', 900],
    ]);
  });
  it('dims boxes that are not pointed out', () => {
    const nodes = toNodes({
      view,
      automatic: auto,
      saved: {},
      marks: [{ signs: {}, highlight: ['b'] }],
      selection: null,
    });
    expect(nodes.map((node) => node.data.dim)).toEqual([true, false]);
  });
  it('dims lines away from the selected box', () => {
    const edges = toEdges({
      view,
      selection: { kind: 'box', id: 'a' },
      nodes: [],
      layout: { positions: auto, routes: { 'a->b': [], 'b->c': [] } },
    });
    expect(edges.map((edge) => edge.data?.dim)).toEqual([false, true]);
    // Only lines the layout knows about follow its routes.
    expect(edges.map((edge) => edge.data?.route !== undefined)).toEqual([true, false]);
  });
  it('leaves drawn lines out of the layout, so drawing one moves nothing', () => {
    expect(layoutInput(view).lines).toHaveLength(1);
  });
  it('grows line width slowly', () => {
    expect(lineWidth(1)).toBe(1.25);
    expect(lineWidth(100000)).toBe(6);
  });
});
