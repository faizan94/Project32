import { toneFill } from '../../design/tone.ts';
import type { PointMark } from './marks.ts';

/** The decision on a point: an icon plus a word. */
export const MarkBadge = ({ mark: { icon: Icon, label, tone } }: { mark: PointMark }) => (
  <span
    className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-tiny font-medium whitespace-nowrap ${toneFill[tone]}`}
  >
    <Icon size={11} aria-hidden />
    {label}
  </span>
);
