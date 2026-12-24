import { ArrowDown, PanelLeftOpen, TriangleAlert } from 'lucide-react';
import { IconButton } from '../../design/Button.tsx';
import { type CurrentReview, useTarget } from '../../state/workspace.ts';
import { nextPath, openPathOf } from './review.ts';
import { useOpenFile } from './useOpenFile.ts';

/** The review panel folded to a slim strip, so the map gets the room. */
export function ReviewRail({ current, onOpen }: { current: CurrentReview; onOpen: () => void }) {
  const openFile = useOpenFile();
  const openPath = openPathOf(useTarget());
  const { progress, warnings, baseMoved } = current.state;
  const notices = warnings.length + (baseMoved ? 1 : 0);
  const paths = current.diff.files.map((file) => file.path);
  const lookedAt = progress.total - progress.open.length;
  return (
    <aside
      aria-label="Review"
      className="flex w-11 shrink-0 flex-col items-center gap-2 border-r border-edge bg-surface py-3"
    >
      <IconButton icon={PanelLeftOpen} label="Show review panel" onClick={onOpen} />
      <span
        className="text-xs text-soft tabular-nums"
        title={`Looked at: ${lookedAt} of ${progress.total} files`}
      >
        {lookedAt}/{progress.total}
      </span>
      {paths.length > 0 && (
        <IconButton
          icon={ArrowDown}
          label="Next file"
          onClick={() => openFile(nextPath(paths, openPath, progress.open))}
        />
      )}
      {notices > 0 && (
        <IconButton
          icon={TriangleAlert}
          label={`Read before you decide: ${notices}`}
          onClick={onOpen}
          className="text-changed!"
        />
      )}
    </aside>
  );
}
