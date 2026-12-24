import type { Box } from '@p32/core';
import { type RefObject, useRef } from 'react';
import { useHighlight } from '../../adapters/useHighlight.ts';
import { errorText } from '../../api/client.ts';
import { useFile } from '../../api/queries.ts';
import { CodeText } from '../../design/CodeLines.tsx';
import { Select } from '../../design/Field.tsx';
import { softMotion } from '../../design/motion.ts';
import { Empty, Failed, Loading, Notice } from '../../design/States.tsx';

export function FileView({
  box,
  gitRef,
  fingerprint,
  removed,
}: {
  box: Box;
  gitRef: string | undefined;
  /** Set for a changed file in a review. */
  fingerprint: string | undefined;
  removed: boolean;
}) {
  const { data, error, refetch } = useFile(box.path, gitRef, fingerprint);
  const lines = useRef<HTMLDivElement>(null);
  if (error) return <Failed error={errorText(error)} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;
  if (data.missing)
    return <Empty title="This file is not here">It may have been moved or deleted.</Empty>;
  const symbols = box.symbols ?? [];
  const jump = (line: number) =>
    lines.current?.children[line - 1]?.scrollIntoView({
      block: 'start',
      behavior: softMotion() > 0 ? 'smooth' : 'auto',
    });
  return (
    <div>
      {removed && (
        <div className="p-3 pb-0">
          <Notice tone="removed">This change removes the file. You see the last version.</Notice>
        </div>
      )}
      {symbols.length > 0 && (
        <div className="sticky top-0 z-10 border-b border-edge bg-surface px-4 py-2">
          <Select
            aria-label="Jump to a function or type"
            value=""
            onChange={(event) => jump(Number(event.target.value))}
          >
            <option value="" disabled>
              Jump to one of {symbols.length} functions and types
            </option>
            {symbols.map((symbol) => (
              <option key={`${symbol.name}:${symbol.line}`} value={symbol.line}>
                {symbol.kind} {symbol.name}
              </option>
            ))}
          </Select>
        </div>
      )}
      {data.text === '' ? (
        <Empty title="This file is empty" />
      ) : (
        <Lines ref={lines} text={data.text} path={box.path} language={data.language} />
      )}
    </div>
  );
}

interface LinesProps {
  ref: RefObject<HTMLDivElement | null>;
  text: string;
  path: string;
  language: string;
}

function Lines({ ref, text, path, language }: LinesProps) {
  const tokens = useHighlight(text, path, language);
  const lines = text.replace(/\n$/, '').split('\n');
  return (
    <div className="overflow-x-auto py-2">
      <div ref={ref} className="w-max min-w-full font-mono text-xs leading-5">
        {lines.map((line, i) => (
          <div key={i} className="flex h-5 scroll-mt-14 pr-4 whitespace-pre hover:bg-hover">
            <span className="w-12 shrink-0 pr-4 text-right text-faint select-none">{i + 1}</span>
            <code>
              <CodeText text={line} tokens={tokens?.[i]} />
            </code>
          </div>
        ))}
      </div>
    </div>
  );
}
