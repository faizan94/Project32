import type { MapView } from '@p32/core';
import { useEffect, useMemo, useState } from 'react';
import { errorText } from '../../api/client.ts';
import { layoutInput } from './flow.ts';
import type { LayoutResult } from './layout.ts';
import { layout } from './layoutWorker.ts';

interface Done {
  viewId: string;
  result: LayoutResult | null;
  error: string | null;
}

/** The automatic layout of a view. Keeps the old one while a changed view is laid out again. */
export function useLayout(view: MapView, viewId: string): Omit<Done, 'viewId'> {
  const [done, setDone] = useState<Done | null>(null);
  // Text, so the layout runs again only when boxes or lines really changed.
  const key = useMemo(() => JSON.stringify(layoutInput(view)), [view]);
  useEffect(() => {
    let current = true;
    layout(JSON.parse(key) as ReturnType<typeof layoutInput>)
      .then((result) => current && setDone({ viewId, result, error: null }))
      .catch(
        (error: unknown) => current && setDone({ viewId, result: null, error: errorText(error) }),
      );
    return () => {
      current = false;
    };
  }, [key, viewId]);
  return done?.viewId === viewId ? done : { result: null, error: null };
}
