import { Info, X } from 'lucide-react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storageKey } from '../../state/storageKey.ts';
import { IconButton } from '../../design/Button.tsx';
import { statusLabel } from '../../design/tone.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { toggleFade, useFade } from './fade.ts';
import { lineWidth } from './flow.ts';

const useLegend = create<{ open: boolean }>()(
  persist((): { open: boolean } => ({ open: true }), { name: storageKey('legend') }),
);
export const useLegendOpen = (): boolean => useLegend((state) => state.open);
export const toggleLegend = (): void => void useLegend.setState(({ open }) => ({ open: !open }));

const weights = [1, 8, 60];
const changes = ['added', 'changed', 'removed', 'moved'] as const;

interface LegendProps {
  /** On a floor with many files, lines are only drawn for the selected file. */
  hasQuietLines: boolean;
  /** There are unchanged boxes that can fade. */
  canFade: boolean;
}

/** Says what lines and colours mean. Closed, it is one small button. */
export function Legend({ hasQuietLines, canFade }: LegendProps) {
  const { review } = useWorkspace();
  const open = useLegendOpen();
  const fades = useFade((state) => state.on);
  if (!open)
    return (
      <IconButton
        icon={Info}
        label="Show the legend"
        className="border border-edge bg-surface"
        onClick={toggleLegend}
      />
    );
  // Low and wide, so it covers little of the map.
  return (
    <section
      aria-label="Legend"
      className="appear flex items-start gap-2 rounded-control border border-edge bg-surface py-1.5 pr-1 pl-2.5 text-xs text-soft"
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 py-0.5">
        {hasQuietLines && <p>Click a file to see its lines.</p>}
        <div className="flex items-center gap-x-3">
          <span>Thicker line: more files use it</span>
          <span aria-hidden className="flex items-center gap-1.5">
            {weights.map((weight) => (
              <span
                key={weight}
                style={{ height: lineWidth(weight) }}
                className="w-5 rounded-full bg-(--wire)"
              />
            ))}
          </span>
        </div>
        {review && (
          <div className="flex items-center gap-x-3">
            {changes.map((status) => (
              <span key={status} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  style={{ background: `var(--${status})` }}
                  className="size-2 rounded-full"
                />
                {statusLabel[status]}
              </span>
            ))}
          </div>
        )}
        {canFade && (
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={fades}
              onChange={toggleFade}
              className="accent-(--accent)"
            />
            Fade what did not change
          </label>
        )}
      </div>
      <IconButton icon={X} label="Close the legend" className="size-6" onClick={toggleLegend} />
    </section>
  );
}
