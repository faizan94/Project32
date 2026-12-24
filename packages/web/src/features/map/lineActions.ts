import type { MapIndex, MapView } from '@p32/core';
import { MoveRight } from 'lucide-react';
import type { Action } from '../../plugins/types.ts';
import { go } from '../../state/place.ts';

/** Shows a line without a mouse. */
export function lineActions(index: MapIndex, view: MapView): Action[] {
  const titleOf = (id: string) => index.byId.get(id)?.title ?? id;
  return view.lines.map((line) => ({
    id: `line-${line.id}`,
    title: `Show line ${titleOf(line.from)} to ${titleOf(line.to)}`,
    group: 'Lines',
    keywords: 'connection import',
    icon: MoveRight,
    notOnCall: true,
    run: () => go({ selection: { kind: 'line', id: line.id } }),
  }));
}
