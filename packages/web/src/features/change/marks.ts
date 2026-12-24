import { type ChangePoint, kindOf, ownValue, type ReviewState } from '@p32/core';
import {
  Check,
  CircleCheck,
  CircleDashed,
  CirclePlus,
  CircleX,
  CornerUpLeft,
  FileQuestion,
  History,
  type LucideIcon,
  Sparkles,
  UserCog,
} from 'lucide-react';
import type { Tone } from '../../design/tone.ts';

/** A sign on a point or an example. Always an icon plus a word. */
export interface PointMark {
  label: string;
  icon: LucideIcon;
  tone: Tone;
  /** From the AI. Drawn with a dashed edge, so it never looks like a computed fact. */
  guess?: boolean;
}

export const resultMarks = {
  failed: { label: 'Failed', icon: CircleX, tone: 'removed' },
  passed: { label: 'Passed', icon: CircleCheck, tone: 'added' },
  'not tried': { label: 'Not tried', icon: CircleDashed, tone: 'neutral' },
} satisfies Record<string, PointMark>;

const engineerMarks = {
  person: { label: 'Needs engineer', icon: UserCog, tone: 'moved' },
  ai: { label: 'AI guess: may need engineer', icon: Sparkles, tone: 'moved', guess: true },
} satisfies Record<string, PointMark>;
export const guessMark: PointMark = {
  label: 'AI guess',
  icon: Sparkles,
  tone: 'accent',
  guess: true,
};

const verdictMarks = {
  accepted: { label: 'Accepted', icon: Check, tone: 'accent' },
  'sent back': { label: 'Sent back', icon: CornerUpLeft, tone: 'changed' },
  engineer: { label: 'Waits for engineer', icon: UserCog, tone: 'moved' },
} satisfies Record<string, PointMark>;
const staleMark: PointMark = { label: 'Look again', icon: History, tone: 'changed' };

/** What the examples of a point gave together. One that failed or was not tried is never hidden. */
function resultOf(state: ReviewState, pointId: string): keyof typeof resultMarks {
  const results = (state.review.examples ?? [])
    .filter((example) => example.pointId === pointId)
    .map(({ id }) => ownValue(state.outcomes, id)?.result);
  if (results.includes('failed')) return 'failed';
  return results.length > 0 && results.every((result) => result === 'passed')
    ? 'passed'
    : 'not tried';
}

export const notCoveredMark: PointMark = {
  label: 'Not covered',
  icon: FileQuestion,
  tone: 'changed',
};

/** The word for the kind of a point. A kind the AI chose is a guess, a label is not. */
function kindMark(point: ChangePoint): PointMark | null {
  const kind = kindOf(point);
  if (kind === 'rest') return notCoveredMark;
  if (kind !== 'extra') return null;
  const isGuess = !point.label;
  return {
    label: isGuess ? 'AI guess: extra' : 'Extra',
    icon: isGuess ? Sparkles : CirclePlus,
    tone: 'changed',
    guess: isGuess,
  };
}

/** The decision that counts, or that an old one does not count any more. */
export function decisionMark({ id, decision }: ChangePoint, state: ReviewState): PointMark | null {
  if (!decision) return null;
  return state.standing.open.includes(id) ? staleMark : verdictMarks[decision.verdict];
}

/** engineer: who marked a risky part this point touches, see whoMarked. */
export function pointMarks(
  point: ChangePoint,
  state: ReviewState,
  engineer: keyof typeof engineerMarks | null,
): PointMark[] {
  return [
    decisionMark(point, state),
    resultMarks[resultOf(state, point.id)],
    engineer && engineerMarks[engineer],
    kindMark(point),
  ].filter((mark) => mark !== null);
}
