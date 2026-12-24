import { fileId, type MapIndex, ownerOf } from '@p32/core';
import { useCallback } from 'react';
import { revealBox } from '../../state/navigate.ts';
import { useWorkspace } from '../../state/workspace.ts';

/** Opens a changed file on the map. A file without a box opens in the box of its folder. */
export function useOpenFile(): (path: string) => void {
  const { index } = useWorkspace();
  return useCallback((path) => openFile(index, path), [index]);
}

export function openFile(index: MapIndex, path: string): void {
  const owner = ownerOf(index, path);
  revealBox(index, owner, { tool: 'changes', ...(owner === fileId(path) ? {} : { path }) });
}
