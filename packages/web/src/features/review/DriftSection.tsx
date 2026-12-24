import type { DriftFinding } from '@p32/core';
import { Radar, RefreshCw } from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { fileName } from '../../design/format.ts';
import { Notice, Working } from '../../design/States.tsx';
import { toneText } from '../../design/tone.ts';
import type { CurrentReview } from '../../state/workspace.ts';
import { cancelDrift, checkDrift, useDrift } from './drift.ts';
import { fitMarks } from './marks.ts';
import { findingsFor } from './review.ts';
import { useOpenFile } from './useOpenFile.ts';

/** Checks whether the code does what the person meant. */
export function DriftSection({ current }: { current: CurrentReview }) {
  const { review } = current.state;
  const { ready, reason, model } = useAi();
  const { running, data, error } = useDrift(current);
  const doubts = data
    ? findingsFor(
        data.findings,
        current.diff.files.map((file) => file.path),
      ).filter((finding) => finding.fit !== 'fits')
    : [];
  return (
    <section aria-label="Intent check" className="space-y-2 border-t border-edge px-4 py-3">
      <div className="flex min-h-8 items-center gap-2">
        <h3 className="flex-1 font-semibold">Does it match the intent?</h3>
        {data && !running && (
          <IconButton
            icon={RefreshCw}
            label="Check again"
            disabled={!ready}
            onClick={() => checkDrift(current, model, true)}
          />
        )}
        {!data && !running && (
          <Button
            icon={Radar}
            disabled={!ready || review.intent === ''}
            onClick={() => checkDrift(current, model)}
          >
            Check
          </Button>
        )}
      </div>
      {!data && !running && reason && <AiOff reason={reason} />}
      {!data && !running && !reason && (
        <p className="text-xs text-faint">
          {review.intent === ''
            ? 'Write the intent first. The code is compared with it.'
            : 'Compares each changed file with the intent.'}
        </p>
      )}
      {running && (
        <Working label="Comparing with the intent" onCancel={() => cancelDrift(current)} />
      )}
      {error && <Notice tone="removed">{error}</Notice>}
      {data && (
        <div className="appear space-y-2">
          <p className="text-soft">{data.summary}</p>
          {doubts.length === 0 && <Notice tone="added">Every file fits the intent.</Notice>}
          <ul>
            {doubts.map((finding) => (
              <Finding key={finding.path} finding={finding} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Finding({ finding }: { finding: DriftFinding }) {
  const openFile = useOpenFile();
  if (finding.fit === 'fits') return null;
  const { icon: Icon, tone, label } = fitMarks[finding.fit];
  return (
    <li>
      <button
        type="button"
        onClick={() => openFile(finding.path)}
        className="-mx-2 flex w-[calc(100%+1rem)] gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-hover"
      >
        <Icon size={14} className={`mt-0.5 shrink-0 ${toneText[tone]}`} aria-label={label} />
        <span className="min-w-0 space-y-0.5">
          <span className="block truncate" title={finding.path}>
            {fileName(finding.path)}
          </span>
          <span className="block text-xs text-soft">{finding.question || finding.why}</span>
        </span>
      </button>
    </li>
  );
}
