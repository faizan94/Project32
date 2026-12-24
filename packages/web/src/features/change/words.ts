import {
  type Example,
  hasTwoAnswers,
  type ReviewState,
  type Run,
  type Standing,
  type Value,
} from '@p32/core';
import { plural } from '../../design/format.ts';

/** Stands next to every "Run". Nothing runs without a click there. */
export const RUN_NOTE =
  "This runs the project's code on this computer, in a separate copy, with files and network closed off as far as Node can. That is not a sandbox.";

export const NOBODY = 'Nobody checked this.';

/** A value the way a person writes it. */
export const valueText = (value: Value): string =>
  value === null ? 'nothing' : value === '' ? 'empty text' : String(value);

/** Reads what the person typed as the same kind of value as the one it is compared with. */
export function readValue(text: string, like: Value | undefined): Value {
  const typed = text.trim();
  if (typeof like === 'string') return typed;
  if (typed !== '' && Number.isFinite(Number(typed))) return Number(typed);
  if (typed === 'true' || typed === 'false') return typed === 'true';
  return typed === 'nothing' || typed === 'null' ? null : typed;
}

/** What one side of the comparison gave. why: the reason when it gave no value. */
export function gaveText(run: Run | undefined): { text: string; why?: string } {
  if (!run) return { text: 'not run' };
  if (run.problem === undefined && run.actual !== undefined) return { text: valueText(run.actual) };
  return run.problem === undefined ? { text: 'no value' } : { text: 'no value', why: run.problem };
}

/** The value that counts as right. Nobody knows it yet while the AI has two answers. */
export function rightText(example: Example, expected: Value | undefined): string {
  if (hasTwoAnswers(example)) return 'not decided';
  if (expected !== undefined) return valueText(expected);
  return example.sameAsBefore ? 'the same as before' : valueText(example.expected);
}

/** Every changed file is in a point, or it is said how many are not. */
export function filesLine(total: number, { notCovered }: Pick<Standing, 'notCovered'>): string {
  const files = `${plural(total, 'file')} changed.`;
  if (notCovered.length === 0) return `${files} ${total === 1 ? 'It is' : 'All'} in a point.`;
  return `${files} ${notCovered.length} in no point.`;
}

/** What was tried, for the line above the sign button. */
export function triedLine({ passed, failed, notTried, unchecked, total }: Standing): string {
  const parts = [
    passed > 0 && `${passed} passed`,
    failed > 0 && `${failed} failed`,
    notTried > 0 && `${notTried} not tried`,
  ].filter(Boolean);
  const examples = parts.length > 0 ? `Examples: ${parts.join(', ')}.` : 'No examples.';
  if (unchecked.length === 0) return examples;
  return `${examples} ${unchecked.length} of ${plural(total, 'point')} without a result.`;
}

export interface SignStep {
  label: string;
  /** null: the button does nothing yet. */
  verdict: 'approved' | 'rejected' | null;
}

/** What the one button at the end says and does. */
export function signStep({
  standing,
  baseMoved,
}: Pick<ReviewState, 'standing' | 'baseMoved'>): SignStep {
  const { total, open, sentBack, engineer, failed, notTried, notCovered, unchecked } = standing;
  if (total === 0) return { label: 'Nothing to sign', verdict: null };
  if (open.length > 0) return { label: `${plural(open.length, 'point')} to decide`, verdict: null };
  if (sentBack > 0)
    return { label: `Send back, ${plural(sentBack, 'point')}`, verdict: 'rejected' };
  if (engineer > 0)
    return {
      label:
        engineer === 1
          ? '1 point waits for an engineer'
          : `${engineer} points wait for an engineer`,
      verdict: null,
    };
  const missing = [
    failed > 0 && `${failed} failed`,
    notTried > 0 && `${notTried} not tried`,
    // Without examples there is nothing "not tried", and that must not look like all is well.
    notTried === 0 && unchecked.length > 0 && `${plural(unchecked.length, 'point')} not checked`,
    notCovered.length > 0 && `${plural(notCovered.length, 'file')} in no point`,
  ].filter(Boolean);
  return {
    label: ['Sign', ...missing].join(', '),
    verdict: standing.canSign && !baseMoved ? 'approved' : null,
  };
}
