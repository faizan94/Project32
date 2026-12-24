import type { ReviewProgress } from '@p32/core';
import { PanelLeftOpen } from 'lucide-react';
import { IconButton } from '../../design/Button.tsx';

/** The review panel folded to a slim strip, so the map gets the room. */
export function ReviewRail({ progress, onOpen }: { progress: ReviewProgress; onOpen: () => void }) {
  const settled = progress.total - progress.open.length;
  return (
    <aside
      aria-label="Review"
      className="flex w-11 shrink-0 flex-col items-center gap-2 border-r border-edge bg-surface py-3"
    >
      <IconButton icon={PanelLeftOpen} label="Show review panel" onClick={onOpen} />
      <span
        className="text-xs text-soft tabular-nums"
        title={`${settled} of ${progress.total} files settled`}
      >
        {settled}/{progress.total}
      </span>
    </aside>
  );
}
