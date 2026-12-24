import { gapWords, type ReviewSummary } from '@p32/core';
import clsx from 'clsx';
import {
  Check,
  CircleDashed,
  CircleX,
  CornerUpLeft,
  HardHat,
  type LucideIcon,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { errorText } from '../../api/client.ts';
import { Button } from '../../design/Button.tsx';
import { ago } from '../../design/format.ts';
import { nextIndex } from '../../design/roving.ts';
import { Empty, Failed, Loading } from '../../design/States.tsx';
import { type Tone, toneText } from '../../design/tone.ts';
import { useAllActions } from '../../plugins/registry.tsx';
import { openReview } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { progressText } from './reviews.ts';
import { useHome, usePicked } from './store.ts';

/** Finished changes shown before the person asks for all. */
const DONE_SHOWN = 3;
const NOT_FROM_HERE = 'Not signed on this computer, cannot be checked';

/** What needs the person, next to the map of the product. */
export function HomeList() {
  const { index, map } = useWorkspace();
  const gaps = gapWords(map);
  const { lists, picked, error, refetch } = useHome();
  const isEmpty = index.byId.size <= 1;
  return (
    <aside
      aria-label="Changes"
      className="flex w-80 shrink-0 flex-col overflow-auto border-r border-edge bg-surface xl:w-90"
    >
      {isEmpty ? (
        <Empty title="Pick a folder">Click the project name at the top.</Empty>
      ) : error && !lists ? (
        <Failed error={errorText(error)} onRetry={() => void refetch()} />
      ) : !lists ? (
        <Loading label="Reading" />
      ) : (
        <Lists {...lists} pickedId={picked?.id} />
      )}
      {gaps && (
        <p className="mt-auto border-t border-edge px-5 py-3 text-xs text-soft [overflow-wrap:anywhere]">
          {gaps}
        </p>
      )}
    </aside>
  );
}

interface ListsProps {
  needsYou: ReviewSummary[];
  done: ReviewSummary[];
  pickedId: string | undefined;
}

function Lists({ needsYou, done, pickedId }: ListsProps) {
  const [isLong, setIsLong] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const shownDone = isLong ? done : done.slice(0, DONE_SHOWN);
  const all = [...needsYou, ...shownDone];
  // The keys work at once. A person who is somewhere else already keeps the focus.
  useEffect(() => {
    if (document.activeElement === document.body)
      list.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-review]') ?? [])];
    const at = rows.findIndex((row) => row === document.activeElement);
    const next = at < 0 ? undefined : all[nextIndex(event.key, at, all.length) ?? -1];
    if (!next) return;
    event.preventDefault();
    usePicked.setState({ id: next.id });
    rows[all.indexOf(next)]?.focus();
  };
  const row = (review: ReviewSummary) => (
    <Row
      key={review.id}
      review={review}
      isPicked={review.id === pickedId}
      // With nothing picked the first row can still be reached.
      isTabStop={review.id === (pickedId ?? all[0]?.id)}
    />
  );
  return (
    <div ref={list} onKeyDown={onKeyDown} className="space-y-5 px-3 py-4">
      <section className="space-y-1.5">
        <div className="flex h-8 items-center justify-between gap-2 pl-2">
          <h2 className="text-title font-semibold">Needs you</h2>
          <StartButton isMain={needsYou.length === 0} />
        </div>
        {needsYou.length === 0 && <p className="px-2 text-soft">Nothing needs you.</p>}
        <ul className="space-y-1">{needsYou.map(row)}</ul>
      </section>
      {done.length > 0 && (
        <section className="space-y-1.5">
          <h2 className="px-2 font-semibold text-soft">Done</h2>
          <ul className="space-y-1">{shownDone.map(row)}</ul>
          {shownDone.length < done.length && (
            <Button variant="ghost" onClick={() => setIsLong(true)}>
              Show all {done.length}
            </Button>
          )}
        </section>
      )}
    </div>
  );
}

/** The dialog belongs to another feature, so this runs its command. */
function StartButton({ isMain }: { isMain: boolean }) {
  const start = useAllActions().find(({ id }) => id === 'start-review');
  return (
    start && (
      <Button icon={Plus} variant={isMain ? 'primary' : 'soft'} onClick={() => start.run()}>
        Start a change
      </Button>
    )
  );
}

interface RowProps {
  review: ReviewSummary;
  isPicked: boolean;
  isTabStop: boolean;
}

/** A click picks and lights up the boxes. Enter, a second click or "Open" opens it. */
function Row({ review, isPicked, isTabStop }: RowProps) {
  const { id, title, head, createdAt, state, standing, problem, fromGit } = review;
  return (
    <li
      className={clsx(
        'flex items-center gap-2 rounded-control border pr-2 transition-colors',
        isPicked ? 'border-accent bg-accent/10' : 'border-transparent hover:bg-hover',
      )}
    >
      <button
        type="button"
        data-review
        aria-current={isPicked || undefined}
        tabIndex={isTabStop ? 0 : -1}
        onClick={(event) => {
          // A key press has no click count.
          if (event.detail === 1) usePicked.setState({ id });
          else openReview(id);
        }}
        className="min-w-0 flex-1 rounded-control py-2 pl-2 text-left"
      >
        <span className="block truncate font-medium" title={title}>
          {title}
        </span>
        <span className="block truncate text-xs text-faint" title={head}>
          {head === 'WORKTREE' ? 'Files on this computer' : head}, {ago(createdAt)}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          {state === 'approved' && !fromGit && <Word icon={Check} tone="added" text="Signed" />}
          {state === 'rejected' && <Word icon={CornerUpLeft} tone="changed" text="Sent back" />}
          {state !== 'open' && fromGit && (
            <Word icon={TriangleAlert} tone="changed" text={NOT_FROM_HERE} />
          )}
          {state === 'open' && (
            <Word
              icon={problem ? TriangleAlert : CircleDashed}
              tone={problem ? 'changed' : 'neutral'}
              text={progressText(review)}
            />
          )}
          {standing && standing.failed > 0 && (
            <Word icon={CircleX} tone="removed" text={`${standing.failed} failed`} />
          )}
          {standing && standing.engineer > 0 && (
            <Word icon={HardHat} tone="changed" text="Needs engineer" />
          )}
        </span>
      </button>
      {isPicked && (
        <Button tabIndex={-1} onClick={() => openReview(id)}>
          Open
        </Button>
      )}
    </li>
  );
}

function Word({ icon: Icon, tone, text }: { icon: LucideIcon; tone: Tone; text: string }) {
  return (
    <span className={clsx('flex min-w-0 items-center gap-1', toneText[tone])}>
      <Icon size={12} className="shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </span>
  );
}
