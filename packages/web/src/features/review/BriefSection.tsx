import { EMPTY } from '@p32/core';
import { ChevronDown, RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { useAi } from '../../api/ai.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button, IconButton } from '../../design/Button.tsx';
import { Notice, Working } from '../../design/States.tsx';
import type { CurrentReview } from '../../state/workspace.ts';
import { withRiskLabel } from './review.ts';
import { useOpenFile } from './useOpenFile.ts';
import { cancelBrief, runBrief, useBrief } from './brief.ts';

/** A short guide to the whole review, for someone who did not write the code. */
export function BriefSection({ current }: { current: CurrentReview }) {
  const { review } = current.state;
  const { ready, reason, model } = useAi();
  const { running, data, error } = useBrief(current);
  const openFile = useOpenFile();
  const [folded, setFolded] = useState(false);
  return (
    <section aria-label="Guide" className="space-y-2 px-4 pb-4">
      {!data && !running && (
        <Button
          icon={Sparkles}
          variant="primary"
          className="w-full"
          disabled={!ready}
          onClick={() => runBrief(current, model)}
        >
          {review.base.ref === EMPTY ? 'Explain this code' : 'Explain this change'}
        </Button>
      )}
      {!data && !running && !reason && (
        <p className="text-xs text-faint">
          {review.intent === ''
            ? 'No intent written yet. This says what the code does, so you can start from there.'
            : 'What it does, where to start, what to check and what to try.'}
        </p>
      )}
      {!data && reason && <AiOff reason={reason} />}
      {running && <Working label="Reading the code" onCancel={() => cancelBrief(current)} />}
      {error && <Notice tone="removed">{error}</Notice>}
      {data && (
        <div className="appear rounded-panel border border-edge bg-raised">
          <div className="flex items-center gap-1 py-1.5 pr-2 pl-3">
            <Sparkles size={14} className="text-accent" aria-hidden />
            <h3 className="flex-1 pl-1 font-semibold">In short</h3>
            <IconButton
              icon={RefreshCw}
              label="Explain again"
              disabled={!ready || running}
              onClick={() => runBrief(current, model, true)}
            />
            <IconButton
              icon={ChevronDown}
              label={folded ? 'Show' : 'Hide'}
              aria-expanded={!folded}
              onClick={() => setFolded(!folded)}
              className={folded ? '-rotate-90' : ''}
            />
          </div>
          {!folded && (
            <div className={`px-3 pb-3 transition-opacity ${running ? 'opacity-50' : ''}`}>
              <Markdown
                text={withRiskLabel(data.markdown)}
                files={current.diff.files.map((file) => file.path)}
                onFile={openFile}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
