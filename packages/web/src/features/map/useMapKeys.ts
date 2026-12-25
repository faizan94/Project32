import { useEffect } from 'react';
import { goUp } from '../../state/navigate.ts';
import { go, openReview, usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';

/** Backspace goes one level up. Escape clears the selection, then goes Home. Not while typing. */
export function useMapKeys(): void {
  const { index } = useWorkspace();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof Element && event.target.closest('input, textarea, select, dialog');
      if (event.key === 'Backspace' && !typing) goUp(index, usePlace.getState());
      if (event.key !== 'Escape' || typing) return;
      if (usePlace.getState().selection) go({ selection: null });
      else openReview(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index]);
}
