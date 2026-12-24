import { FolderOpen } from 'lucide-react';
import type { Action, Feature } from '../../plugins/types.ts';
import { shortPath } from './paths.ts';
import { ProjectMenu } from './ProjectMenu.tsx';
import { ProjectWatch } from './ProjectWatch.tsx';
import { openFolder, otherFolders, pickFolder, useProjectList } from './projects.ts';

/** Not on a call: opening another folder would end it. */
function useProjectActions(): Action[] {
  const { data } = useProjectList();
  const recent = data ? otherFolders(data) : [];
  return [
    {
      id: 'open-folder',
      title: 'Open folder...',
      group: 'Project',
      keywords: 'project directory switch local computer',
      icon: FolderOpen,
      notOnCall: true,
      run: () => void pickFolder(),
    },
    ...recent.map(({ root, name }): Action => ({
      id: `open-recent:${root}`,
      title: `Open recent: ${name}`,
      group: 'Project',
      keywords: `project folder switch ${root}`,
      detail: shortPath(root),
      icon: FolderOpen,
      notOnCall: true,
      run: () => void openFolder(root),
    })),
  ];
}

export const projects: Feature = {
  id: 'projects',
  parts: [
    { id: 'project-menu', slot: 'top-left', order: -1, Component: ProjectMenu },
    { id: 'project-watch', slot: 'overlay', Component: ProjectWatch },
  ],
  useActions: useProjectActions,
};
