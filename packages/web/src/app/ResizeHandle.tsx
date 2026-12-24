import type { KeyboardEvent, PointerEvent } from 'react';
import { INSPECTOR_MIN as MIN, useInspectorWidth } from '../state/narrow.ts';
import { useSettings } from '../state/settings.ts';

const MAX = 1100;
const STEP = 32;

function setWidth(width: number): void {
  useSettings.setState({ inspectorWidth: Math.round(Math.min(MAX, Math.max(MIN, width))) });
}

/** The left edge of the inspector. Drag it, or focus it and use the arrow keys. */
export function ResizeHandle() {
  const width = useInspectorWidth();
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      setWidth(window.innerWidth - event.clientX);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') setWidth(width + STEP);
    if (event.key === 'ArrowRight') setWidth(width - STEP);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize inspector"
      aria-valuenow={width}
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none transition-colors hover:bg-accent/40"
    />
  );
}
