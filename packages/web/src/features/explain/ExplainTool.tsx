import type { ExplainResult } from '@p32/core';
import { RefreshCw } from 'lucide-react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { cancelAiTask, useAi, useAiTask } from '../../api/ai.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button } from '../../design/Button.tsx';
import { Segmented } from '../../design/Segmented.tsx';
import { Notice, Working } from '../../design/States.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import { explainKey, type Mode, runExplain, setMode, useMode } from './explain.ts';

const modes: { value: Mode; label: string }[] = [
  { value: 'explain', label: 'Explain' },
  { value: 'challenge', label: 'Challenge' },
];

const intro = {
  explain: {
    box: 'What it does and how it fits with the rest.',
    change: 'What this change does and why it matters.',
  },
  challenge: {
    box: 'Risks, weak spots and questions to ask.',
    change: 'Risks in this change and questions to ask before you approve.',
  },
};

export function ExplainTool({ target, workspace }: ToolProps) {
  const mode = useMode((state) => state.mode);
  const { ready, reason, model } = useAi();
  const reviewId = workspace.review?.state.review.id;
  const boxId = target.kind === 'box' ? target.box.id : '';
  const key = explainKey({ boxId, mode, reviewId });
  const { running, data, error } = useAiTask<ExplainResult>(key);
  if (target.kind !== 'box') return null;
  const start = (fresh: boolean) => runExplain({ boxId, mode, reviewId, model }, fresh);
  const aboutChange = target.changed.length > 0;
  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center gap-3">
        <Segmented label="Kind of answer" value={mode} options={modes} onChange={setMode} />
        {data && !running && (
          <Button variant="ghost" icon={RefreshCw} disabled={!ready} onClick={() => start(true)}>
            Ask again
          </Button>
        )}
      </div>
      {error && <Notice tone="removed">{error}</Notice>}
      {running && (
        <Working
          label={mode === 'explain' ? 'Reading the code' : 'Looking for risks'}
          onCancel={() => cancelAiTask(key)}
        />
      )}
      {!data && !running && (
        <div className="space-y-3">
          <p className="text-soft">{intro[mode][aboutChange ? 'change' : 'box']}</p>
          {reason ? (
            <AiOff reason={reason} />
          ) : (
            <Button variant="primary" disabled={!ready} onClick={() => start(false)}>
              {mode === 'explain' ? 'Explain' : 'Challenge'} this {aboutChange ? 'change' : 'box'}
            </Button>
          )}
        </div>
      )}
      {data && (
        <div className={running ? 'opacity-50 transition-opacity' : 'appear'}>
          <Markdown text={data.markdown} />
          <p className="mt-4 text-xs text-faint">
            {data.model}
            {data.cached && ', saved answer (the code did not change since)'}
          </p>
        </div>
      )}
    </div>
  );
}
