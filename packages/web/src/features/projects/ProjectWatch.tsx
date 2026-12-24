import { useEffect, useRef } from 'react';
import { useProject } from '../../api/queries.ts';
import { startOver } from './projects.ts';

/** Another tab can move the server to another folder. This page then shows the wrong project. */
export function ProjectWatch() {
  const root = useProject().data?.root;
  const first = useRef(root);
  useEffect(() => {
    first.current ??= root;
    if (root !== undefined && root !== first.current) startOver();
  }, [root]);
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
