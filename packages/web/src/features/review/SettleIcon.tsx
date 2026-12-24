import type { SettleState } from '@p32/core';
import { toneText } from '../../design/tone.ts';
import { settleMarks } from './marks.ts';
import { settleLabel } from './review.ts';

export function SettleIcon({ state }: { state: SettleState }) {
  if (state === 'none') return null;
  const { icon: Icon, tone } = settleMarks[state];
  return (
    <span
      role="img"
      aria-label={settleLabel[state]}
      title={settleLabel[state]}
      className={toneText[tone]}
    >
      <Icon size={14} aria-hidden />
    </span>
  );
}
