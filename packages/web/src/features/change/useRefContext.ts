import { useMemo } from 'react';
import { useProject, useRefs } from '../../api/queries.ts';
import type { RefContext } from './refNames.ts';

export function useRefContext(): RefContext {
  const { data: project } = useProject();
  const { data: refs } = useRefs();
  return useMemo(
    () => ({
      project: project?.name ?? '',
      plainFolder: project?.plainFolder ?? false,
      commits: refs?.commits ?? [],
    }),
    [project, refs],
  );
}
