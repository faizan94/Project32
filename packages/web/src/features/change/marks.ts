import type { ChangePoint, ReviewState } from '@p32/core';
import { Check, CornerUpLeft, History, type LucideIcon, UserCog } from 'lucide-react';
import type { Tone } from '../../design/tone.ts';

/** The sign of a decision. Always an icon plus a word. */
export interface PointMark {
  label: string;
  icon: LucideIcon;
  tone: Tone;
}

// Green stands for what the person accepted, and for nothing a tool or the AI found.
const verdictMarks = {
  accepted: { label: 'Accepted', icon: Check, tone: 'added' },
  'sent back': { label: 'Needs changes', icon: CornerUpLeft, tone: 'changed' },
  engineer: { label: 'Needs an engineer', icon: UserCog, tone: 'moved' },
} satisfies Record<string, PointMark>;
const staleMark: PointMark = { label: 'Look again', icon: History, tone: 'changed' };

/** The decision that counts, or that an old one does not count any more. */
export function decisionMark({ id, decision }: ChangePoint, state: ReviewState): PointMark | null {
  if (!decision) return null;
  return state.standing.open.includes(id) ? staleMark : verdictMarks[decision.verdict];
}
