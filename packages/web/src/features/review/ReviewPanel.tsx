import { EMPTY } from '@p32/core';
import { PanelLeftClose, Pencil } from 'lucide-react';
import { Button, IconButton } from '../../design/Button.tsx';
import { fileName } from '../../design/format.ts';
import { Notice } from '../../design/States.tsx';
import { type CurrentReview, useTarget, useWorkspace } from '../../state/workspace.ts';
import { Attention } from './Attention.tsx';
import { BriefSection } from './BriefSection.tsx';
import { ChangedFiles } from './ChangedFiles.tsx';
import { Decision } from './Decision.tsx';
import { DriftSection } from './DriftSection.tsx';
import { usePanelOpen } from './panelOpen.ts';
import { askIntent, askTitle } from './questions.ts';
import { RecordPath } from './RecordPath.tsx';
import { openPathOf, reviewScope } from './review.ts';
import { ReviewRail } from './ReviewRail.tsx';
import { useOpenFile } from './useOpenFile.ts';
import { useRefContext } from './useRefContext.ts';
import { useReviewActions } from './useReviewActions.ts';

/** The left column during a review: intent, progress, changed files and the decision. */
export function ReviewPanel() {
  const { review: current } = useWorkspace();
  const actions = useReviewActions(current?.state);
  const [open, toggle] = usePanelOpen();
  const context = useRefContext();
  if (!current) return null;
  const { review, progress } = current.state;
  if (!open) return <ReviewRail current={current} onOpen={toggle} />;
  const closed = review.approval !== undefined;
  const whole = review.base.ref === EMPTY;
  const scope = reviewScope(review.base.ref, review.head.ref, context);
  return (
    <aside
      aria-label="Review"
      className="flex w-(--side-width) shrink-0 flex-col border-r border-edge bg-surface"
    >
      <div className="min-h-0 flex-1 overflow-auto">
        <header className="space-y-1 px-4 pt-3.5 pb-3">
          <div className="flex items-start gap-1">
            <h2 className="min-w-0 flex-1 text-title font-semibold [overflow-wrap:anywhere]">
              {review.title}
            </h2>
            {!closed && (
              <IconButton
                icon={Pencil}
                label="Rename review"
                onClick={() => void askTitle(actions, review.title)}
              />
            )}
            <IconButton icon={PanelLeftClose} label="Hide review panel" onClick={toggle} />
          </div>
          {scope !== review.title && <p className="truncate text-xs text-faint">{scope}</p>}
          <div className="flex items-start gap-1 pt-1">
            <p className="min-w-0 flex-1 whitespace-pre-wrap text-soft [overflow-wrap:anywhere]">
              {review.intent ||
                `Write what this ${whole ? 'code' : 'change'} was meant to do, so you can check the code against it.`}
            </p>
            {!closed && (
              <IconButton
                icon={Pencil}
                label="Edit intent"
                onClick={() => void askIntent(actions, review)}
              />
            )}
          </div>
        </header>
        <Progress current={current} />
        {progress.total > 0 && <BriefSection current={current} />}
        <DriftSection current={current} />
        <ChangedFiles current={current} />
        {current.state.recordPath && (
          <div className="space-y-2 border-t border-edge px-4 py-2">
            {current.state.recordProblem && (
              <Notice tone="changed">{current.state.recordProblem}</Notice>
            )}
            <RecordPath path={current.state.recordPath} />
          </div>
        )}
      </div>
      <Attention state={current.state} actions={actions} />
      <Decision state={current.state} actions={actions} />
    </aside>
  );
}

function Progress({ current }: { current: CurrentReview }) {
  const openPath = openPathOf(useTarget());
  const at = current.diff.files.findIndex((file) => file.path === openPath) + 1;
  const { progress } = current.state;
  const { total, ok, concern, stale, open } = progress;
  const parts = [
    { key: 'ok', count: ok, color: 'bg-added', label: '' },
    { key: 'concern', count: concern, color: 'bg-removed', label: `${concern} with a concern` },
    {
      key: 'stale',
      count: stale.length,
      color: 'bg-changed',
      label: `${stale.length} to look at again`,
    },
  ].filter((part) => part.count > 0);
  const notes = parts.filter((part) => part.key !== 'ok').map((part) => part.label);
  return (
    <section aria-label="Progress" className="space-y-2 px-4 pb-4">
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-hover">
        {parts.map(({ key, count, color }) => (
          <div
            key={key}
            className={`${color} transition-[width]`}
            style={{ width: `${(count / total) * 100}%` }}
          />
        ))}
      </div>
      <p className="text-xs text-soft">
        Looked at: {[`${total - open.length} of ${total}`, ...notes].join(', ')}.
        {at > 0 && ` You are on number ${at}.`}
      </p>
      <ChangedSince current={current} />
    </section>
  );
}

/** The code can change under the person. An old verdict no longer counts, so say which one. */
function ChangedSince({ current }: { current: CurrentReview }) {
  const openFile = useOpenFile();
  const { review, progress } = current.state;
  const stale = current.diff.files
    .map((file) => file.path)
    .filter((path) => progress.stale.includes(path));
  const [first] = stale;
  if (first === undefined || review.approval) return null;
  const verdict = review.files[first]?.verdict === 'concern' ? 'concern' : 'OK';
  return (
    <Notice tone="changed">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1">
          {stale.length === 1
            ? `${fileName(first)} changed after your ${verdict}.`
            : `${fileName(first)} and ${stale.length - 1} more changed after your verdict.`}
        </p>
        <Button onClick={() => openFile(first)}>Look again</Button>
      </div>
    </Notice>
  );
}
