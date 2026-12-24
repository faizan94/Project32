import { useEffect, useMemo, useState } from 'react';
import { errorText } from '../../api/client.ts';
import type { FloorView } from './codeFloor.ts';
import { layoutInput } from './flow.ts';
import type { LayoutInput, LayoutResult } from './layout.ts';
import { layout } from './layoutWorker.ts';
import { plainRows } from './rows.ts';
import type { Shape } from './shape.ts';

interface Done {
  name: string;
  result: LayoutResult | null;
  /** Why the boxes stand in plain rows. */
  error: string | null;
}

/**
 * The automatic layout of a view. Keeps the old one while a changed view is laid out again, but
 * only under the same name, so the map is never fitted to the layout of another review.
 * When the layout fails, the boxes stand in plain rows. The map is never empty.
 */
export function useLayout(
  view: FloorView,
  shape: Shape,
  name: string,
): Omit<Done, 'name'> & { retry: () => void } {
  const [done, setDone] = useState<Done | null>(null);
  const [tries, setTries] = useState(0);
  // Text, so the layout runs again only when boxes or lines really changed.
  const key = useMemo(() => JSON.stringify(layoutInput(view, shape)), [view, shape]);
  useEffect(() => {
    let current = true;
    const input = JSON.parse(key) as LayoutInput;
    layout(input)
      .then((result) => current && setDone({ name, result, error: null }))
      .catch(
        (error: unknown) =>
          current && setDone({ name, result: plainRows(input), error: errorText(error) }),
      );
    return () => {
      current = false;
    };
  }, [key, name, tries]);
  const retry = () => {
    setDone(null);
    setTries(tries + 1);
  };
  return { ...(done?.name === name ? done : { result: null, error: null }), retry };
}
