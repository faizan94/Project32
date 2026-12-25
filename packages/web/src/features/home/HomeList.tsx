import type { ReviewSummary } from '@p32/core';
import clsx from 'clsx';
import {
  Check,
  CircleDashed,
  CircleX,
  CornerUpLeft,
  HardHat,
  LoaderCircle,
  type LucideIcon,
  Plus,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { reviewStepKey, useAiTask } from '../../api/ai.ts';
import { errorText } from '../../api/client.ts';
import { useProject, useReviews } from '../../api/queries.ts';
import { Button } from '../../design/Button.tsx';
import { ago, plural } from '../../design/format.ts';
import { nextIndex } from '../../design/roving.ts';
import { Empty, Failed, Loading } from '../../design/States.tsx';
import { type Tone, toneText } from '../../design/tone.ts';
import { useAllActions } from '../../plugins/registry.tsx';
import { openReview } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { homeLists, progressText } from './reviews.ts';

/** Finished changes shown before the person asks for all. */
const DONE_SHOWN = 3;
const NOT_FROM_HERE = 'Not signed off on this computer, cannot be checked';

/** The first screen: what needs the person. */
export function HomeList() {
  const { index } = useWorkspace();
  const project = useProject().data?.name ?? 'this project';
  const { data, error, refetch } = useReviews();
  if (index.byId.size <= 1)
    return <Empty title="Pick a folder">Click the project name at the top.</Empty>;
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <header className="flex items-center justify-between gap-4 pl-2">
        <h1 className="min-w-0 truncate text-title font-semibold" title={project}>
          {project}
        </h1>
        <StartButton />
      </header>
      {data ? (
        <Lists reviews={data} project={project} />
      ) : error ? (
        <Failed error={errorText(error)} onRetry={() => void refetch()} />
      ) : (
        <Loading label="Reading" />
      )}
    </div>
  );
}

function Lists({ reviews, project }: { reviews: ReviewSummary[]; project: string }) {
  const [isLong, setIsLong] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const { needsYou, done } = homeLists(reviews);
  const shownDone = isLong ? done : done.slice(0, DONE_SHOWN);
  // The keys work at once. A person who is somewhere else already keeps the focus.
  useEffect(() => {
    if (document.activeElement === document.body)
      list.current?.querySelector<HTMLElement>('[data-review]')?.focus();
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-review]') ?? [])];
    const at = rows.findIndex((row) => row === document.activeElement);
    const next = at < 0 ? undefined : rows[nextIndex(event.key, at, rows.length) ?? -1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  if (reviews.length === 0)
    return (
      <p className="px-2 text-soft">
        Review what an AI changed here, see what was checked, and decide.
      </p>
    );
  return (
    <div ref={list} onKeyDown={onKeyDown} className="space-y-6">
      <section className="space-y-1.5">
        <h2 className="px-2 font-semibold">Needs you</h2>
        {needsYou.length === 0 && <p className="px-2 text-soft">Nothing open in {project}.</p>}
        <Rows reviews={needsYou} />
      </section>
      {done.length > 0 && (
        <section className="space-y-1.5">
          <h2 className="px-2 font-semibold text-soft">Done</h2>
          <Rows reviews={shownDone} />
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
function StartButton() {
  const start = useAllActions().find(({ id }) => id === 'start-review');
  return (
    start && (
      <Button icon={Plus} variant="primary" onClick={() => start.run()}>
        Review a change
      </Button>
    )
  );
}

const Rows = ({ reviews }: { reviews: ReviewSummary[] }) => (
  <ul className="space-y-1">
    {reviews.map((review) => (
      <Row key={review.id} review={review} />
    ))}
  </ul>
);

function Row({ review }: { review: ReviewSummary }) {
  const { id, title, head, createdAt, state, standing, problem, fromGit, movedOn } = review;
  const isReading = useAiTask(reviewStepKey('points', id)).running;
  return (
    <li>
      <button
        type="button"
        data-review
        onClick={() => openReview(id)}
        className="w-full rounded-control p-2 text-left transition-colors hover:bg-hover"
      >
        <span className="block truncate font-medium" title={title}>
          {title}
        </span>
        <span className="block truncate text-xs text-faint" title={head}>
          {head === 'WORKTREE' ? 'Files on this computer' : head}, {ago(createdAt)}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          {movedOn && <Word icon={RefreshCw} tone="changed" text="New code since you decided." />}
          {state === 'approved' && !fromGit && <Word icon={Check} tone="added" text="Signed off" />}
          {state === 'rejected' && <Word icon={CornerUpLeft} tone="changed" text="Needs changes" />}
          {state !== 'open' && fromGit && (
            <Word icon={TriangleAlert} tone="changed" text={NOT_FROM_HERE} />
          )}
          {state === 'open' && isReading && (
            <Word icon={LoaderCircle} tone="accent" text="The AI is reading it" />
          )}
          {state === 'open' && !isReading && (
            <Word
              icon={problem ? TriangleAlert : CircleDashed}
              tone={problem ? 'changed' : 'neutral'}
              text={progressText(review)}
            />
          )}
          {standing && standing.failed > 0 && (
            <Word
              icon={CircleX}
              tone="removed"
              text={`${plural(standing.failed, 'example')} failed`}
            />
          )}
          {standing && standing.engineer > 0 && (
            <Word
              icon={HardHat}
              tone="changed"
              text={plural(standing.engineer, 'needs an engineer', 'need an engineer')}
            />
          )}
        </span>
      </button>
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
