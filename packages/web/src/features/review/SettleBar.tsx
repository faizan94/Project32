import { type DriftFinding, settleState } from '@p32/core';
import { Check, MessageSquareWarning, Undo2 } from 'lucide-react';
import { Button, IconButton } from '../../design/Button.tsx';
import { fileName } from '../../design/format.ts';
import { Notice } from '../../design/States.tsx';
import { toneText } from '../../design/tone.ts';
import type { ToolProps } from '../../plugins/types.ts';
import { useDrift } from './drift.ts';
import { fitMarks } from './marks.ts';
import { askConcern, giveOk } from './questions.ts';
import { useRefused } from './refused.ts';
import { findingsFor, settleLabel } from './review.ts';
import { SettleIcon } from './SettleIcon.tsx';
import { useReviewActions } from './useReviewActions.ts';

/** Settles everything that changed in the selected box. Stays in sight under every tab. */
export function SettleBar({ target, workspace }: ToolProps) {
  const state = workspace.review?.state;
  const actions = useReviewActions(state);
  const refused = useRefused((store) => store.refused);
  const { data: drift } = useDrift(state?.review.id ?? '');
  if (!state || target.kind !== 'box' || target.changed.length === 0) return null;
  const { review, progress } = state;
  const paths = target.changed.map((file) => file.path);
  const settled = settleState(paths, review, progress);
  const done = paths.filter((path) => !progress.open.includes(path)).length;
  const comments = [...new Set(paths.map((path) => review.files[path]?.comment).filter(Boolean))];
  const doubts = findingsFor(drift?.findings ?? [], paths).filter(
    (finding) => finding.fit !== 'fits',
  );
  return (
    <footer className="max-h-[45%] shrink-0 space-y-3 overflow-auto border-t border-edge bg-raised p-3">
      {doubts.length > 0 && (
        <ul className="space-y-2">
          {doubts.map((finding) => (
            <Doubt key={finding.path} finding={finding} showFile={paths.length > 1} />
          ))}
        </ul>
      )}
      {comments.length > 0 && (
        <p className="text-soft [overflow-wrap:anywhere]">{comments.join(' / ')}</p>
      )}
      {refused?.reviewId === review.id && refused.paths.some((path) => paths.includes(path)) && (
        <Notice tone="removed">Your verdict was not saved. {refused.text}</Notice>
      )}
      <div className="flex items-center gap-2">
        <SettleIcon state={settled} />
        <span className="min-w-0 flex-1 truncate text-soft">
          {settleLabel[settled]}
          {paths.length > 1 && `, ${done} of ${paths.length} files settled`}
        </span>
        {!review.approval && (
          <>
            {done > 0 && (
              <IconButton
                icon={Undo2}
                label="Clear verdict"
                disabled={actions.busy}
                onClick={() => actions.settle({ paths, verdict: null })}
              />
            )}
            <Button
              icon={MessageSquareWarning}
              disabled={actions.busy}
              onClick={() => void askConcern(actions, paths, comments[0])}
            >
              Concern
            </Button>
            <Button
              icon={Check}
              variant={settled === 'ok' ? 'soft' : 'primary'}
              disabled={actions.busy || settled === 'ok'}
              onClick={() => void giveOk(actions, review, paths)}
            >
              {paths.length > 1 ? `OK all ${paths.length}` : 'OK'}
            </Button>
          </>
        )}
      </div>
    </footer>
  );
}

function Doubt({ finding, showFile }: { finding: DriftFinding; showFile: boolean }) {
  if (finding.fit === 'fits') return null;
  const { icon: Icon, tone, label } = fitMarks[finding.fit];
  return (
    <li className="flex gap-2">
      <Icon size={14} className={`mt-0.5 shrink-0 ${toneText[tone]}`} aria-label={label} />
      <div className="min-w-0 space-y-0.5">
        <p className="text-soft">
          {showFile && <span className="text-ink">{fileName(finding.path)}: </span>}
          {finding.why}
        </p>
        {finding.question && <p className="font-medium">{finding.question}</p>}
      </div>
    </li>
  );
}
