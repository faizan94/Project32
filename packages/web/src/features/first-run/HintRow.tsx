import { PRODUCT } from '@p32/core';
import { AudioLines, type LucideIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { IconButton } from '../../design/Button.tsx';
import { usePlace } from '../../state/place.ts';
import { storageKey } from '../../state/storageKey.ts';

/** Kept in this browser, so closing it once is enough. */
export const useHint = create<{ closed: boolean }>()(
  persist((): { closed: boolean } => ({ closed: false }), { name: storageKey('first-run') }),
);

/** Longer than a double click, so the page does not move between the two clicks. */
const DELAY = 400;

const steps: { icon?: LucideIcon; what: string; does: string }[] = [
  { what: 'The project name', does: 'opens any folder on this computer' },
  { what: 'Click a box', does: 'opens it' },
  { what: 'The arrow', does: 'looks inside' },
  { what: 'Ctrl+K', does: 'reaches everything' },
  { what: 'Review', does: 'starts a review' },
  { icon: AudioLines, what: 'Talk', does: `lets you speak with ${PRODUCT.name}` },
];

/** The first steps in one row, until the person closes it. */
export function HintRow() {
  const closed = useHint((state) => state.closed);
  const isIdle = usePlace((place) => place.selection === null && place.floor !== 'business');
  const [isShown, setIsShown] = useState(isIdle);
  useEffect(() => {
    const timer = setTimeout(() => setIsShown(isIdle), DELAY);
    return () => clearTimeout(timer);
  }, [isIdle]);
  if (closed || !isShown) return null;
  return (
    <div
      role="note"
      aria-label="First steps"
      className="flex shrink-0 items-center justify-center gap-2 border-b border-edge bg-surface px-3 py-0.5"
    >
      <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-soft">
        {steps.map(({ icon: Icon, what, does }) => (
          <li key={what}>
            {Icon && <Icon size={13} className="mr-1 inline text-ink" aria-hidden />}
            <span className="font-medium text-ink">{what}</span> {does}
          </li>
        ))}
      </ul>
      <IconButton
        icon={X}
        label="Close for good"
        onClick={() => useHint.setState({ closed: true })}
      />
    </div>
  );
}
