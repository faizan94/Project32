import type { ToolProps } from '../../plugins/types.ts';
import { FileView } from './FileView.tsx';
import { GroupFiles } from './GroupFiles.tsx';

export function CodeTool({ target, workspace }: ToolProps) {
  if (target.kind !== 'box') return null;
  const { box } = target;
  if (box.kind === 'group') return <GroupFiles box={box} index={workspace.index} />;
  return <FileView box={box} />;
}
