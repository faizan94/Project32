import type { ToolProps } from '../../plugins/types.ts';
import { FileView } from './FileView.tsx';
import { GroupFiles } from './GroupFiles.tsx';

export function CodeTool({ target, workspace }: ToolProps) {
  if (target.kind !== 'box') return null;
  const { box } = target;
  if (box.kind === 'group') return <GroupFiles box={box} index={workspace.index} />;
  const { state } = workspace.review ?? {};
  const removed = workspace.review?.diff.boxes[box.id]?.status === 'removed';
  // A removed file only exists on the base side.
  const ref = removed ? workspace.review?.diff.base.sha : workspace.review?.diff.head.sha;
  return (
    <FileView
      box={box}
      gitRef={ref}
      fingerprint={state?.fingerprints[box.path]}
      removed={removed}
    />
  );
}
