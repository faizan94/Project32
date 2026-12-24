import type { FileChange, FilePatch, ReviewState } from '@p32/core';
import clsx from 'clsx';
import { UnfoldVertical, WrapText } from 'lucide-react';
import { type ReactElement, useEffect, useMemo, useState } from 'react';
import type { CodeToken } from '../../adapters/highlighter.ts';
import { useHighlight } from '../../adapters/useHighlight.ts';
import { errorText } from '../../api/client.ts';
import { keys, queryClient, useReviewPatch } from '../../api/queries.ts';
import { Button, IconButton } from '../../design/Button.tsx';
import { CodeText } from '../../design/CodeLines.tsx';
import { Empty, Failed, Loading, Notice } from '../../design/States.tsx';
import { CHECKED, drawnKey, markDrawn, setChecked, useDrawn } from '../../state/drawn.ts';
import { useSettings } from '../../state/settings.ts';
import { type DiffRow, type DiffSection, foldRows, lineDiff, toSections } from './lineDiff.ts';
import { edgeOf, useSeenParts } from './useSeenParts.ts';

export function PatchView({ change, state }: { change: FileChange; state: ReviewState }) {
  const { id } = state.review;
  const { path } = change;
  const fingerprint = state.fingerprints[path];
  const { data, error, refetch } = useReviewPatch(id, path, fingerprint);
  const drawn = data?.fingerprint;
  const { locked = false, inexact = false, note } = data ?? {};
  const hasText = data !== undefined && !locked && !data.binary && data.before !== data.after;
  const key = drawnKey(id, path);
  useEffect(() => {
    if (drawn === undefined) return;
    // Text is only seen when its changed parts were in view. The diff keeps track of that.
    if (!hasText) markDrawn(key, { fingerprint: drawn, total: 0, locked, inexact });
    // The code changed between the two reads. Read the review again, so both fit.
    if (drawn !== fingerprint) void queryClient.invalidateQueries({ queryKey: keys.review(id) });
  }, [drawn, hasText, locked, inexact, id, key, fingerprint]);
  // What was read stays on screen when reading it again fails, because an OK on it still counts.
  if (!data)
    return error ? <Failed error={errorText(error)} onRetry={() => void refetch()} /> : <Loading />;
  return (
    <>
      {data.oldPath && (
        <p className="px-4 pt-3 text-xs text-moved [overflow-wrap:anywhere]">
          Moved from {data.oldPath}
        </p>
      )}
      {hasText && note && (
        <div className="px-4 pt-3">
          <Notice tone="changed">{note}</Notice>
        </div>
      )}
      {!hasText && (
        <Empty title={note ?? (data.binary ? 'This is not a text file' : 'The text is the same')}>
          {!note && data.binary && 'Its content cannot be shown here.'}
          {/* A locked file can be free by now. */}
          {(locked || drawn !== fingerprint) && (
            <Button onClick={() => void refetch()}>Read again</Button>
          )}
        </Empty>
      )}
      {inexact && !state.review.approval && <CheckedTick drawnAs={key} patch={data} />}
      {hasText && <Diff key={drawn} patch={data} drawnAs={key} />}
    </>
  );
}

/** The page cannot promise that this text is the whole change, so the person has to. */
function CheckedTick({ patch, drawnAs }: { patch: FilePatch; drawnAs: string }) {
  const checked = useDrawn((all) => all[drawnAs]?.checked ?? false);
  return (
    <label className="flex items-center gap-2 px-4 pt-3 font-medium">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => setChecked(drawnAs, patch.fingerprint, event.target.checked)}
        className="accent-(--accent)"
      />
      {CHECKED}
    </label>
  );
}

function Diff({ patch, drawnAs }: { patch: FilePatch; drawnAs: string }) {
  const { before, after, path, oldPath, language, fingerprint, inexact = false } = patch;
  const wrap = useSettings((settings) => settings.wrapLines);
  const sections = useMemo(() => toSections(foldRows(lineDiff(before, after))), [before, after]);
  const total = sections.filter((section) => section.kind === 'changed').length;
  const box = useSeenParts(drawnAs, fingerprint, total, inexact);
  const beforeTokens = useHighlight(before, oldPath ?? path, language);
  const afterTokens = useHighlight(after, path, language);
  const tokensFor = (row: DiffRow): CodeToken[] | undefined =>
    row.after !== undefined ? afterTokens?.[row.after - 1] : beforeTokens?.[(row.before ?? 0) - 1];
  return (
    <>
      <div className="flex justify-end px-2 pt-1">
        <IconButton
          icon={WrapText}
          label="Wrap long lines"
          aria-pressed={wrap}
          onClick={() => useSettings.setState({ wrapLines: !wrap })}
          className={clsx(wrap && 'text-accent')}
        />
      </div>
      <div className="overflow-x-auto pb-2">
        <div
          ref={box}
          className={clsx(
            'font-mono text-xs leading-5',
            wrap
              ? 'whitespace-pre-wrap [overflow-wrap:anywhere]'
              : 'w-max min-w-full whitespace-pre',
          )}
        >
          {drawSections(sections, tokensFor)}
        </div>
      </div>
    </>
  );
}

type TokensFor = (row: DiffRow) => CodeToken[] | undefined;

/** Only unchanged lines can be folded. Two parts, so an open or folded state never moves over. */
export const drawSections = (sections: DiffSection[], tokensFor: TokensFor): ReactElement[] =>
  sections.map((section, i) =>
    section.kind === 'hidden' ? (
      <Folded key={i} rows={section.rows} tokensFor={tokensFor} />
    ) : section.kind === 'same' ? (
      <Rows key={i} rows={section.rows} tokensFor={tokensFor} />
    ) : (
      <Part key={i} part={section.part} rows={section.rows} tokensFor={tokensFor} />
    ),
  );

function Part({ part, rows, tokensFor }: RowsProps & { part: number }) {
  return (
    <div className="relative">
      <span {...edgeOf(part, 'start')} aria-hidden className="absolute inset-x-0 top-0 h-px" />
      <Rows rows={rows} tokensFor={tokensFor} />
      <span {...edgeOf(part, 'end')} aria-hidden className="absolute inset-x-0 bottom-0 h-px" />
    </div>
  );
}

interface RowsProps {
  rows: DiffRow[];
  tokensFor: TokensFor;
}

const Rows = ({ rows, tokensFor }: RowsProps) =>
  rows.map((row, i) => <Row key={i} row={row} tokens={tokensFor(row)} />);

function Folded({ rows, tokensFor }: RowsProps) {
  const [shown, setShown] = useState(false);
  if (shown) return <Rows rows={rows} tokensFor={tokensFor} />;
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className="sticky left-0 my-1 flex h-6 items-center gap-2 px-4 font-sans text-faint transition-colors hover:text-ink"
    >
      <UnfoldVertical size={12} aria-hidden />
      Show {rows.length} unchanged {rows.length === 1 ? 'line' : 'lines'}
    </button>
  );
}

const signs = { same: ' ', added: '+', removed: '-' };

function Row({ row, tokens }: { row: DiffRow; tokens: CodeToken[] | undefined }) {
  return (
    <div
      className={clsx(
        'flex min-h-5 pr-4',
        row.kind === 'added' && 'bg-added/13',
        row.kind === 'removed' && 'bg-removed/13',
      )}
    >
      <span className="w-10 shrink-0 pr-2 text-right text-faint select-none">{row.before}</span>
      <span className="w-10 shrink-0 pr-2 text-right text-faint select-none">{row.after}</span>
      <span className={clsx('w-4 shrink-0 select-none', row.kind !== 'same' && toneOf[row.kind])}>
        {signs[row.kind]}
      </span>
      <code className="min-w-0 flex-1">
        <CodeText text={row.text} tokens={tokens} />
      </code>
    </div>
  );
}

const toneOf = { added: 'text-added', removed: 'text-removed' };
