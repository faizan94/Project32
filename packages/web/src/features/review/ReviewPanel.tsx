import type { ReviewProgress } from '@p32/core';
import { PanelLeftClose, Pencil } from 'lucide-react';
import { IconButton } from '../../design/Button.tsx';
import { useWorkspace } from '../../state/workspace.ts';
import { ChangedFiles } from './ChangedFiles.tsx';
import { Decision } from './Decision.tsx';
import { DriftSection } from './DriftSection.tsx';
import { usePanelOpen } from './panelOpen.ts';
import { askIntent, askTitle } from './questions.ts';
import { refName } from './review.ts';
import { ReviewRail } from './ReviewRail.tsx';
import { useReviewActions } from './useReviewActions.ts';

/** The left column during a review: intent, progress, changed files and the decision. */
export function ReviewPanel() {
  const { review: current } = useWorkspace();
  const actions = useReviewActions(current?.state);
  const [open, toggle] = usePanelOpen();
  if (!current) return null;
  const { review, progress } = current.state;
  if (!open) return <ReviewRail progress={progress} onOpen={toggle} />;
  const closed = review.approval !== undefined;
  return (
    <aside
      aria-label="Review"
      className="flex w-(--side-width) shrink-0 flex-col border-r border-edge bg-surface"
    >
      <div className="min-h-0 flex-1 overflow-auto">
        <header className="space-y-1 px-4 pt-3.5 pb-3">
          <div className="flex items-start gap-1">
            <h2 className="min-w-0 flex-1 text-[15px] font-semibold [overflow-wrap:anywhere]">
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
          <p className="truncate text-xs text-faint">
            {refName(review.base.ref)} to {refName(review.head.ref)}
          </p>
          <div className="flex items-start gap-1 pt-1">
            <p className="min-w-0 flex-1 whitespace-pre-wrap text-soft [overflow-wrap:anywhere]">
              {review.intent ||
                'Write what this change was meant to do, so you can check the code against it.'}
            </p>
            {!closed && (
              <IconButton
                icon={Pencil}
                label="Edit intent"
                onClick={() => void askIntent(actions, review.intent)}
              />
            )}
          </div>
        </header>
        <Progress progress={progress} />
        <DriftSection review={review} />
        <ChangedFiles current={current} />
      </div>
      <Decision state={current.state} actions={actions} />
    </aside>
  );
}

function Progress({ progress }: { progress: ReviewProgress }) {
  const { total, ok, concern, stale, open } = progress;
  const parts = [
    { key: 'ok', count: ok, color: 'bg-added', label: `${ok} OK` },
    { key: 'concern', count: concern, color: 'bg-removed', label: `${concern} with a concern` },
    {
      key: 'stale',
      count: stale.length,
      color: 'bg-changed',
      label: `${stale.length} changed after your verdict`,
    },
  ].filter((part) => part.count > 0);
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
        {total - open.length} of {total} files settled
        {parts.length > 0 && `: ${parts.map((part) => part.label).join(', ')}`}
      </p>
    </section>
  );
}
