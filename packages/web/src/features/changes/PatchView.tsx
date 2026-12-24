import type { FileChange, FilePatch, ReviewState } from '@p32/core';
import clsx from 'clsx';
import { UnfoldVertical } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CodeToken } from '../../adapters/highlighter.ts';
import { useHighlight } from '../../adapters/useHighlight.ts';
import { errorText } from '../../api/client.ts';
import { useReviewPatch } from '../../api/queries.ts';
import { CodeText } from '../../design/CodeLines.tsx';
import { Empty, Failed, Loading } from '../../design/States.tsx';
import { type DiffBlock, type DiffRow, foldRows, lineDiff } from './lineDiff.ts';

export function PatchView({ change, state }: { change: FileChange; state: ReviewState }) {
  const { data, error, refetch } = useReviewPatch(
    state.review.id,
    change.path,
    state.fingerprints[change.path],
  );
  if (error) return <Failed error={errorText(error)} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;
  return (
    <>
      {data.oldPath && (
        <p className="px-4 pt-3 text-xs text-moved [overflow-wrap:anywhere]">
          Moved from {data.oldPath}
        </p>
      )}
      {data.note ? (
        <Empty title={data.note} />
      ) : data.binary ? (
        <Empty title="This is not a text file">Its content cannot be shown here.</Empty>
      ) : data.before === data.after ? (
        <Empty title="The text is the same" />
      ) : (
        <Diff patch={data} />
      )}
    </>
  );
}

function Diff({ patch }: { patch: FilePatch }) {
  const { before, after, path, oldPath, language } = patch;
  const blocks = useMemo(() => foldRows(lineDiff(before, after)), [before, after]);
  const beforeTokens = useHighlight(before, oldPath ?? path, language);
  const afterTokens = useHighlight(after, path, language);
  const tokensFor = (row: DiffRow): CodeToken[] | undefined =>
    row.after !== undefined ? afterTokens?.[row.after - 1] : beforeTokens?.[(row.before ?? 0) - 1];
  return (
    <div className="overflow-x-auto py-2">
      <div className="w-max min-w-full font-mono text-xs leading-5">
        {blocks.map((block, i) => (
          <Block key={i} block={block} tokensFor={tokensFor} />
        ))}
      </div>
    </div>
  );
}

interface BlockProps {
  block: DiffBlock;
  tokensFor: (row: DiffRow) => CodeToken[] | undefined;
}

function Block({ block, tokensFor }: BlockProps) {
  const [shown, setShown] = useState(block.kind === 'rows');
  if (!shown) {
    return (
      <button
        type="button"
        onClick={() => setShown(true)}
        className="sticky left-0 my-1 flex h-6 items-center gap-2 px-4 font-sans text-faint transition-colors hover:text-ink"
      >
        <UnfoldVertical size={12} aria-hidden />
        Show {block.rows.length} unchanged {block.rows.length === 1 ? 'line' : 'lines'}
      </button>
    );
  }
  return block.rows.map((row, i) => <Row key={i} row={row} tokens={tokensFor(row)} />);
}

const signs = { same: ' ', added: '+', removed: '-' };

function Row({ row, tokens }: { row: DiffRow; tokens: CodeToken[] | undefined }) {
  return (
    <div
      className={clsx(
        'flex h-5 pr-4 whitespace-pre',
        row.kind === 'added' && 'bg-added/13',
        row.kind === 'removed' && 'bg-removed/13',
      )}
    >
      <span className="w-10 shrink-0 pr-2 text-right text-faint select-none">{row.before}</span>
      <span className="w-10 shrink-0 pr-2 text-right text-faint select-none">{row.after}</span>
      <span className={clsx('w-4 shrink-0 select-none', row.kind !== 'same' && toneOf[row.kind])}>
        {signs[row.kind]}
      </span>
      <code>
        <CodeText text={row.text} tokens={tokens} />
      </code>
    </div>
  );
}

const toneOf = { added: 'text-added', removed: 'text-removed' };
