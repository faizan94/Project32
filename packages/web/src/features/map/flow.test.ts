import { type Box, lineId, type MapView, type ViewLine } from '@p32/core';
import { describe, expect, it } from 'vitest';
import type { FloorView } from './codeFloor.ts';
import { layoutInput, lineWidth, rectOf, toEdges, toNodes } from './flow.ts';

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
      marks: [],
      nodes: [],
      layout: { positions: auto, routes: { 'a->b': [], 'b->c': [] }, frames: {} },
    });
    expect(edges.map((edge) => edge.data?.dim)).toEqual([false, true]);
    // Only lines the layout knows about follow its routes.
    expect(edges.map((edge) => edge.data?.route !== undefined)).toEqual([true, false]);
  });
  it('leaves drawn lines out of the layout, so drawing one moves nothing', () => {
    expect(layoutInput(view, 'wide').lines).toHaveLength(1);
  });
  it('grows line width slowly', () => {
    expect(lineWidth(1)).toBe(1.25);
    expect(lineWidth(100000)).toBe(3);
  });
  it('points out boxes with only the lines between them, and says which one failed', () => {
    const lines = [line('a', 'b'), line('b', 'c'), line('a', 'c')];
    const marks = [{ signs: {}, highlight: ['a', 'b'], failed: ['b'] }];
    const automatic = { a: { x: 0, y: 0 }, b: { x: 400, y: 0 }, c: { x: 800, y: 0 } };
    const shown = { boxes: view.boxes, lines };
    const nodes = toNodes({ view: shown, automatic, saved: {}, marks, selection: null });
    expect(nodes.map(({ data }) => [data.lit, data.failed, data.dim])).toEqual([
      [true, false, false],
      [true, true, false],
      [false, false, true],
    ]);
    const layout = { positions: automatic, routes: {}, frames: {} };
    const edges = toEdges({ view: shown, selection: null, marks, nodes, layout });
    expect(edges.map(({ id }) => id)).toEqual([lineId('a', 'b', 'import')]);
  });
  it('places the parts the same with a change and without it', () => {
    const parts = view.boxes.map((part) => ({ ...part, kind: 'part' as const }));
    const now = [line('a', 'b')];
    const gone = { ...line('b', 'c'), change: 'removed' as const };
    const input = (lines: ViewLine[]) =>
      layoutInput({ boxes: parts, lines }, 'wide').lines.map(({ from, to }) => `${from}${to}`);
    expect(input([...now, gone])).toEqual(input(now));
  });
  it('says what a box uses outside the map, among many files only for the selected one', () => {
    const outsideOn = (shown: FloorView) =>
      toNodes({
        view: shown,
        automatic: auto,
        saved: {},
        marks: [],
        selection: { kind: 'box', id: 'a' },
        outside: new Map(['a', 'b'].map((id) => [id, { uses: 1, usedBy: 0 }])),
      }).map((node) => node.data.outside?.uses);
    expect(outsideOn(view)).toEqual([1, 1]);
    expect(outsideOn({ ...view, frames: { sections: [], files: {} } })).toEqual([1, undefined]);
  });
  it('makes room when a box grows by its description', () => {
    const boxes = [box('a'), { ...box('b'), summary: 'Sends mail' }, box('c')];
    const saved = { a: { x: 0, y: 90 }, b: { x: 0, y: 0 }, c: { x: 0, y: 180 } };
    const nodes = toNodes({
      view: { boxes, lines: [] },
      automatic: {},
      saved,
      marks: [],
      selection: null,
    });
    const rects = nodes.map(rectOf);
    for (const [i, one] of rects.entries())
      for (const other of rects.slice(i + 1))
        expect(
          one.x + one.width <= other.x ||
            other.x + other.width <= one.x ||
            one.y + one.height <= other.y ||
            other.y + other.height <= one.y,
        ).toBe(true);
  });
  it('draws lines between files in frames only for the selected file', () => {
    const files = Object.fromEntries(
      ['a', 'b', 'c'].map((id) => [id, { sectionId: 's', folder: '' }]),
    );
    const framed = {
      boxes: view.boxes,
      lines: [line('a', 'b'), line('c', 'a')],
      frames: { sections: [], files },
    };
    const count = (id: string | null) =>
      toEdges({
        view: framed,
        selection: id ? { kind: 'box', id } : null,
        marks: [],
        nodes: [],
        layout: { positions: {}, routes: {}, frames: {} },
      }).length;
    expect([count(null), count('a'), count('b')]).toEqual([0, 2, 1]);
  });
});
