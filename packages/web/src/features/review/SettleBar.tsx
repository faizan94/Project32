import { type DriftFinding, settleState } from '@p32/core';
import { ArrowDown, Check, MessageSquareWarning, Undo2 } from 'lucide-react';
import { Button, IconButton } from '../../design/Button.tsx';
import { dateTime, fileName } from '../../design/format.ts';
import { Notice } from '../../design/States.tsx';
import { toneText } from '../../design/tone.ts';
import type { ToolProps } from '../../plugins/types.ts';
import { drawnKey, jumpToUnseen, useDrawn } from '../../state/drawn.ts';
import { go } from '../../state/place.ts';
import { useDrift } from './drift.ts';
import { fitMarks } from './marks.ts';
import { askClear, askConcern, giveOk } from './questions.ts';
import { useRefused } from './refused.ts';
import { findingsFor, nextPath, settleLabel, withoutOk, withUnseenParts } from './review.ts';
import { SettleIcon } from './SettleIcon.tsx';
import { useOpenFile } from './useOpenFile.ts';
import { useReviewActions } from './useReviewActions.ts';

/** Settles everything that changed in the selected box. Stays in sight under every tab. */
export function SettleBar({ target, workspace }: ToolProps) {
  const state = workspace.review?.state;
  const actions = useReviewActions(state);
  const refused = useRefused((store) => store.refused);
  const drawn = useDrawn();
  const openFile = useOpenFile();
  const { data: drift } = useDrift(workspace.review);
  if (!state || target.kind !== 'box' || target.changed.length === 0) return null;
  const { review, progress } = state;
  const paths = target.changed.map((file) => file.path);
  const settled = settleState(paths, review, progress);
  const left = withoutOk(paths, review, progress);
  const blocked = actions.blocked(left);
  const unseen = withUnseenParts(left, state, drawn);
  const verdict = paths.length === 1 ? review.files[paths[0] ?? ''] : undefined;
  const files = workspace.review?.diff.files.map((file) => file.path) ?? [];
  const concernBlocked = actions.blocked(paths);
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
      {settled === 'stale' && verdict && (
        <p className="text-soft">
          You marked this {verdict.verdict === 'ok' ? 'OK' : 'with a concern'} on{' '}
          {dateTime(verdict.at)}. It changed since.
        </p>
      )}
      {!review.approval && blocked && (
        <div className="flex min-h-8 items-center gap-2 text-xs text-changed">
          <p className="min-w-0 flex-1">{blocked}</p>
          {unseen && (
            <Button
              onClick={() => {
                go({ tool: 'changes' });
                jumpToUnseen(drawnKey(review.id, unseen));
              }}
            >
              Go to next unseen part
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <SettleIcon state={settled} />
        <span className="min-w-24 flex-1 truncate text-soft">
          {settleLabel[settled]}
          {paths.length > 1 && `, ${done} of ${paths.length} files looked at`}
        </span>
        {!review.approval && done > 0 && (
          <IconButton
            icon={Undo2}
            label="Clear verdict"
            disabled={actions.busy}
            onClick={() => void askClear(actions, review, paths)}
          />
        )}
        {!review.approval && (
          <>
            <Button
              icon={MessageSquareWarning}
              disabled={actions.busy || concernBlocked !== ''}
              title={concernBlocked || undefined}
              onClick={() => void askConcern(actions, review, paths)}
            >
              Concern
            </Button>
            <Button
              icon={Check}
              variant={settled === 'ok' ? 'soft' : 'primary'}
              disabled={actions.busy || settled === 'ok' || blocked !== ''}
              onClick={() => void giveOk(actions, review, left)}
            >
              {left.length > 1 ? `OK all ${left.length}` : 'OK'}
            </Button>
          </>
        )}
        <Button
          icon={ArrowDown}
          onClick={() => openFile(nextPath(files, paths.at(-1), progress.open))}
        >
          Next file
        </Button>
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
