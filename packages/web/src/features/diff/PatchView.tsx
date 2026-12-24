import { type FilePatch, ownValue, type ReviewState } from '@p32/core';
import clsx from 'clsx';
import { UnfoldVertical, WrapText } from 'lucide-react';
import { type ReactElement, useEffect, useMemo, useState } from 'react';
import type { CodeToken } from '../../adapters/highlighter.ts';
import { useHighlight } from '../../adapters/useHighlight.ts';
import { errorText } from '../../api/client.ts';
import { keys, queryClient, useReviewPatch } from '../../api/queries.ts';
import { Button, IconButton } from '../../design/Button.tsx';
import { CodeText } from '../../design/CodeLines.tsx';
import { plural } from '../../design/format.ts';
import { Empty, Failed, Loading, Notice } from '../../design/States.tsx';
import { toneText } from '../../design/tone.ts';
import { useSettings } from '../../state/settings.ts';
import { type DiffBlock, type DiffRow, foldRows, lineDiff } from './lineDiff.ts';

/** The changed lines of one file. Showing them is what makes the file "served" for a decision. */
export function PatchView({ path, state }: { path: string; state: ReviewState }) {
  const { id, approval } = state.review;
  const fingerprint = state.fingerprints[path];
  const { data, error, refetch } = useReviewPatch(id, path, fingerprint);
  const drawn = data?.fingerprint;
  const known = ownValue(state.review.served?.files ?? {}, path);
  const isOpen = !approval;
  useEffect(() => {
    // The code changed between the two reads, or the review does not know yet that this was shown.
    if (drawn !== undefined && (drawn !== fingerprint || (isOpen && drawn !== known)))
      void queryClient.invalidateQueries({ queryKey: keys.review(id) });
  }, [drawn, fingerprint, known, isOpen, id]);
  // What was read stays on screen when reading it again fails.
  if (!data)
    return error ? <Failed error={errorText(error)} onRetry={() => void refetch()} /> : <Loading />;
  const { locked = false, note } = data;
  const hasText = !locked && !data.binary && data.before !== data.after;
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
      {hasText && <Diff key={drawn} patch={data} />}
    </>
  );
}

function Diff({ patch }: { patch: FilePatch }) {
  const { before, after, path, oldPath, language } = patch;
  const wrap = useSettings((settings) => settings.wrapLines);
  const blocks = useMemo(() => foldRows(lineDiff(before, after)), [before, after]);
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
          className={clsx(
            'font-mono text-xs leading-5',
            wrap
              ? 'whitespace-pre-wrap [overflow-wrap:anywhere]'
              : 'w-max min-w-full whitespace-pre',
          )}
        >
          {drawBlocks(blocks, tokensFor)}
        </div>
      </div>
    </>
  );
}

type TokensFor = (row: DiffRow) => CodeToken[] | undefined;

/** Only unchanged lines can be folded. Two parts, so an open or folded state never moves over. */
export const drawBlocks = (blocks: DiffBlock[], tokensFor: TokensFor): ReactElement[] =>
  blocks.map((block, i) =>
    block.kind === 'hidden' ? (
      <Folded key={i} rows={block.rows} tokensFor={tokensFor} />
    ) : (
      <Rows key={i} rows={block.rows} tokensFor={tokensFor} />
    ),
  );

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
      Show {plural(rows.length, 'unchanged line')}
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
      <span className={clsx('w-4 shrink-0 select-none', row.kind !== 'same' && toneText[row.kind])}>
        {signs[row.kind]}
      </span>
      <code className="min-w-0 flex-1">
        <CodeText text={row.text} tokens={tokens} />
      </code>
    </div>
  );
}
