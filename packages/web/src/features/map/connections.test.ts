import { fileId, groupId, indexMap, type MapDoc, type Part, ROOT_ID, viewAt } from '@p32/core';
import { describe, expect, it } from 'vitest';
import { withParts } from '../../state/parts.ts';
import { connectionsOf, outsideOf, underlyingLines } from './connections.ts';
import { box, line } from '../../test/boxes.ts';

const map: MapDoc = {
  schema: 1,
  boxes: [
    box(ROOT_ID, null),
    ...['orders', 'db', 'api'].map((name) => box(groupId(name), ROOT_ID)),
    box(fileId('orders/create.ts'), groupId('orders')),
    box(fileId('orders/refund.ts'), groupId('orders')),
    box(fileId('db/client.ts'), groupId('db')),
    box(fileId('db/users.ts'), groupId('db')),
    box(fileId('api/server.ts'), groupId('api')),
  ],
  lines: [
    line(fileId('orders/create.ts'), fileId('db/client.ts')),
    line(fileId('orders/create.ts'), fileId('db/users.ts')),
    line(fileId('orders/refund.ts'), fileId('orders/create.ts')),
    line(fileId('api/server.ts'), fileId('orders/create.ts')),
  ],
};
const index = indexMap(map);
const part = (id: string, covers: string[]): Part => ({
  id,
  title: id,
  summary: '',
  covers,
  risky: false,
  by: 'ai',
});
const workspace = withParts(map, [part('part:sales', ['orders', 'api']), part('part:db', ['db'])]);
const names = (list: { box: { path: string }; count: number }[]) =>
  list.map((one) => [one.box.path, one.count]);

describe('connections', () => {
  it('lists the files a file uses and is used by, in any folder', () => {
    const { uses, usedBy } = connectionsOf(workspace, fileId('orders/create.ts'));
    expect(names(uses)).toEqual([
      ['db/client.ts', 1],
      ['db/users.ts', 1],
    ]);
    expect(names(usedBy)).toEqual([
      ['api/server.ts', 1],
      ['orders/refund.ts', 1],
    ]);
  });
  it('lists folders for a folder, and leaves out what stays inside', () => {
    const { uses, usedBy } = connectionsOf(workspace, groupId('orders'));
    expect(names(uses)).toEqual([['db', 2]]);
    expect(names(usedBy)).toEqual([['api', 1]]);
  });
  it('lists parts for a part', () => {
    const list = (id: string) => {
      const { uses, usedBy } = connectionsOf(workspace, id);
      return [uses, usedBy].map((all) => all.map(({ box: { id: to }, count }) => [to, count]));
    };
    expect(list('part:sales')).toEqual([[['part:db', 2]], []]);
    expect(list('part:db')).toEqual([[], [['part:sales', 2]]]);
  });
  it('finds the imports between two folders, in one direction', () => {
    const between = (from: string, to: string) =>
      underlyingLines(map, index, { kind: 'import', from: groupId(from), to: groupId(to) });
    expect(between('orders', 'db')).toEqual(map.lines.slice(0, 2));
    expect(between('db', 'orders')).toEqual([]);
  });
  it('counts the lines that leave the map', () => {
    const outside = outsideOf(map, index, viewAt(map, groupId('orders')));
    expect(outside.get(fileId('orders/create.ts'))).toEqual({ uses: 2, usedBy: 1 });
    expect(outside.has(fileId('orders/refund.ts'))).toBe(false);
    expect(outsideOf(map, index, viewAt(map)).size).toBe(0);
  });
});
