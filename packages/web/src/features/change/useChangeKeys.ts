import type { PointVerdict } from '@p32/core';
import { useEffect, useEffectEvent } from 'react';
import { go, openReview } from '../../state/place.ts';
import { toggleCode } from './ui.ts';
import type { CurrentPoint } from './useCurrentPoint.ts';

const VERDICTS: Record<string, PointVerdict> = { a: 'accepted', n: 'sent back', e: 'engineer' };

/** Where the keys are for writing or for a dialog, not for the page. */
const BUSY = 'input, textarea, select, dialog, [contenteditable]';

type KeyStep =
  | { do: 'move'; by: 1 | -1 }
  | { do: 'decide'; verdict: PointVerdict }
  | { do: 'code' | 'read' | 'back' };

interface Pressed {
  key: string;
  repeat: boolean;
  /** Ctrl, Alt or the Windows key is down. */
  withModifier: boolean;
  /** The person types, or a dialog is open. */
  isTyping: boolean;
  /** Which part of the page has the focus. */
  inside: 'points' | 'evidence' | null;
}

/** What a key does on this page. There is none for the end of a review. */
export function keyStep(pressed: Pressed): KeyStep | null {
  const { key, repeat, withModifier, isTyping, inside } = pressed;
  if (isTyping || withModifier) return null;
  // The arrows scroll the evidence while it has the focus.
  if (key === 'ArrowDown' && inside !== 'evidence') return { do: 'move', by: 1 };
  if (key === 'ArrowUp' && inside !== 'evidence') return { do: 'move', by: -1 };
  // A key held down must not decide one point after the other.
  if (repeat) return null;
  if (key === 'Escape') return { do: 'back' };
  if (key === 'Enter') return inside === 'points' ? { do: 'read' } : null;
  const verdict = VERDICTS[key.toLowerCase()];
  if (verdict) return { do: 'decide', verdict };
  return key.toLowerCase() === 'c' ? { do: 'code' } : null;
}

const focusOn = (selector: string): void => document.querySelector<HTMLElement>(selector)?.focus();

/** The keyboard path through a change. */
export function useChangeKeys(current: CurrentPoint | null): void {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // Another part of the page took this key already, such as the ask bar closing itself.
    if (event.defaultPrevented) return;
    const at = event.target instanceof Element ? event.target : null;
    const step = keyStep({
      key: event.key,
      repeat: event.repeat,
      withModifier: event.ctrlKey || event.altKey || event.metaKey,
      isTyping: Boolean(at?.closest(BUSY) ?? document.querySelector('dialog[open]')),
      inside: at?.closest('[data-points]')
        ? 'points'
        : at?.closest('[data-evidence]')
          ? 'evidence'
          : null,
    });
    if (!step) return;
    const { points = [], point } = current ?? {};
    if (step.do === 'back') {
      if (at?.closest('[data-evidence]') && point) focusOn('[data-points] [aria-current=true]');
      else openReview(null);
      return;
    }
    if (!current || !point) return;
    event.preventDefault();
    if (step.do === 'move') {
      const next = points[points.indexOf(point) + step.by];
      if (next) go({ pointId: next.id });
    } else if (step.do === 'decide') void current.decide(step.verdict);
    else if (step.do === 'code') toggleCode(point.id);
    else focusOn('[data-evidence]');
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
