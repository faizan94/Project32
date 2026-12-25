import { useEffect, useRef } from 'react';
import { dismiss, toast } from '../../design/toast.tsx';
import { openName, startOver, useProjectList } from './projects.ts';

/**
 * Another tab can move the server to another folder. This page then shows the wrong project, so it
 * says which one is open and leads there. Only the list tells it. Every other request for the old
 * folder is refused.
 */
export function ProjectWatch() {
  const { data } = useProjectList();
  const first = useRef(data?.current);
  useEffect(() => {
    if (!data) return;
    first.current ??= data.current;
    if (data.current === first.current) return;
    const text = `${openName(data)} is open now.`;
    // This tone stays on screen until the person acts.
    toast(text, 'removed', { label: 'Show it', run: startOver });
    return () => dismiss(text);
  }, [data]);
  useEffect(() => {
    // Going back in the browser can bring back a whole page as it was, with the old project in it.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  return null;
}
