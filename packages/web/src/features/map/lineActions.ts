import type { MapIndex, MapView } from '@p32/core';
import { MoveRight, Spline } from 'lucide-react';
import type { Action } from '../../plugins/types.ts';
import { go } from '../../state/place.ts';
import { askLink } from './link.ts';

/** Shows a line or draws one without a mouse. selected: the box a new line starts at. */
export function lineActions(index: MapIndex, view: MapView, selected: string | null): Action[] {
  const titleOf = (id: string) => index.byId.get(id)?.title ?? id;
  const from = view.boxes.find((box) => box.id === selected);
  return [
    ...(from ? view.boxes.filter((box) => box !== from) : []).map((box) => ({
      id: `connect-${box.id}`,
      title: `Connect ${from?.title} to ${box.title}`,
      group: 'Selected box',
      keywords: 'draw line',
      icon: Spline,
      notOnCall: true,
      run: () => void askLink(index, selected ?? '', box.id),
    })),
    ...view.lines
      .filter((line) => line.kind !== 'realizes')
      .map((line) => ({
        id: `line-${line.id}`,
        title: `Show line ${titleOf(line.from)} to ${titleOf(line.to)}`,
        group: 'Lines',
        keywords: 'connection import',
        icon: MoveRight,
        notOnCall: true,
        run: () => go({ selection: { kind: 'line', id: line.id } }),
      })),
  ];
}
