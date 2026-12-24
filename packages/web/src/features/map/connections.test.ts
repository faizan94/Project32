import {
  type Box,
  fileId,
  groupId,
  indexMap,
  lineId,
  type MapDoc,
  type Part,
  ROOT_ID,
  viewAt,
} from '@p32/core';
import { describe, expect, it } from 'vitest';
import { withParts } from '../../state/parts.ts';
import { connectionsOf, outsideOf } from './connections.ts';

const box = (id: string, parentId: string | null): Box => ({
  id,
  parentId,
  lineCount: 1,
  floor: id.startsWith('file') ? 'code' : 'architecture',
  kind: id.startsWith('file') ? 'file' : 'group',
  title: id,
  summary: '',
  path: id.slice(id.indexOf(':') + 1),
  fileCount: 1,
});
const line = (from: string, to: string) => ({
  id: lineId(fileId(from), fileId(to)),
  from: fileId(from),
  to: fileId(to),
  kind: 'import' as const,
  weight: 1,
});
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
    line('orders/create.ts', 'db/client.ts'),
    line('orders/create.ts', 'db/users.ts'),
    line('orders/refund.ts', 'orders/create.ts'),
    line('api/server.ts', 'orders/create.ts'),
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
const names = (list: { box: Box; count: number }[]) => list.map((one) => [one.box.path, one.count]);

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
  it('counts the lines that leave the map', () => {
    const outside = outsideOf(map, index, viewAt(map, groupId('orders')));
    expect(outside.get(fileId('orders/create.ts'))).toEqual({ uses: 2, usedBy: 1 });
    expect(outside.has(fileId('orders/refund.ts'))).toBe(false);
    expect(outsideOf(map, index, viewAt(map)).size).toBe(0);
  });
});
