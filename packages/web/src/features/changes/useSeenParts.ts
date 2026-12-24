import { type RefObject, useEffect, useRef } from 'react';
import { softMotion } from '../../design/motion.ts';
import { jumpToUnseen, markDrawn, markParts, useJump } from '../../state/drawn.ts';

/** On the first and last line of each part. A part counts when both were in view. */
export const edgeOf = (part: number, side: 'start' | 'end') => ({
  'data-part': part,
  'data-side': side,
});

const nameOf = (edge: Element): string => `${edge.getAttribute('data-part')}${sideOf(edge)}`;
const sideOf = (edge: Element) => (edge.getAttribute('data-side') === 'end' ? 'end' : 'start');

/** Follows which changed parts were in view, and scrolls to the next one when asked. */
export function useSeenParts(
  key: string,
  fingerprint: string,
  total: number,
  inexact: boolean,
): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null);
  const edges = useRef(new Set<string>());
  useEffect(() => {
    const seen = new Set<string>();
    edges.current = seen;
    markDrawn(key, { fingerprint, total, locked: false, inexact });
    const observer = new IntersectionObserver((entries) => {
      const parts: number[] = [];
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        seen.add(nameOf(target));
        const part = Number(target.getAttribute('data-part'));
        if (seen.has(`${part}start`) && seen.has(`${part}end`)) parts.push(part);
      }
      if (parts.length > 0) markParts(key, fingerprint, parts);
    });
    box.current?.querySelectorAll('[data-part]').forEach((edge) => observer.observe(edge));
    return () => observer.disconnect();
  }, [key, fingerprint, total, inexact]);

  const isAsked = useJump((jump) => jump.key === key);
  useEffect(() => {
    if (!isAsked) return;
    jumpToUnseen(null);
    const next = [...(box.current?.querySelectorAll('[data-part]') ?? [])].find(
      (edge) => !edges.current.has(nameOf(edge)),
    );
    next?.scrollIntoView({
      block: sideOf(next),
      behavior: softMotion() > 0 ? 'smooth' : 'auto',
    });
  }, [isAsked]);
  return box;
}
