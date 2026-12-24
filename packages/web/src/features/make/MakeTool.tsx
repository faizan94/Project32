import type { MakeRequest, MakeResult } from '@p32/core';
import clsx from 'clsx';
import { Copy, FileText, ListChecks, type LucideIcon, Presentation } from 'lucide-react';
import { useState } from 'react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { cancelAiTask, startAiTask, useAi, useAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button } from '../../design/Button.tsx';
import { onRovingKey, rovingTab } from '../../design/roving.ts';
import { copyText } from '../../design/share.ts';
import { Notice, Working } from '../../design/States.tsx';
import type { ToolProps } from '../../plugins/types.ts';

type Kind = MakeRequest['kind'];

const kinds: { kind: Kind; label: string; hint: string; icon: LucideIcon }[] = [
  { kind: 'doc', label: 'Doc', hint: 'A short page that explains this box', icon: FileText },
  {
    kind: 'slides',
    label: 'Slides outline',
    hint: 'Points for a talk, slide by slide',
    icon: Presentation,
  },
  { kind: 'task', label: 'Task', hint: 'Work someone can pick up', icon: ListChecks },
];

/** Makes a document from what is really in the box. */
export function MakeTool({ target }: ToolProps) {
  const [kind, setKind] = useState<Kind>('doc');
  const { ready, reason, model } = useAi();
  const boxId = target.kind === 'box' ? target.box.id : '';
  const key = ['make', kind, boxId].join('|');
  const { running, data, error } = useAiTask<MakeResult>(key);
  const start = () =>
    void startAiTask(key, (signal) =>
      api.make({ boxId, kind, ...(model ? { model } : {}) }, signal),
    );
  const chosen = kinds.find((entry) => entry.kind === kind);
  return (
    <div className="space-y-4 p-4">
      <div
        role="radiogroup"
        aria-label="What to make"
        onKeyDown={onRovingKey}
        className="grid grid-cols-3 gap-2"
      >
        {kinds.map(({ kind: value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === kind}
            tabIndex={rovingTab(value === kind)}
            onClick={() => setKind(value)}
            className={clsx(
              'flex items-center justify-center gap-2 rounded-control border px-2 py-2.5 transition-colors',
              value === kind
                ? 'border-accent text-ink'
                : 'border-edge text-soft hover:border-edge-strong',
            )}
          >
            <Icon size={15} className="shrink-0" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <p className="text-soft">{chosen?.hint}. It is saved in the project.</p>
      {reason ? (
        <AiOff reason={reason} />
      ) : (
        !running && (
          <Button variant={data ? 'soft' : 'primary'} disabled={!ready} onClick={start}>
            {data ? 'Make a new one' : 'Make it'}
          </Button>
        )
      )}
      {running && <Working label="Writing" onCancel={() => cancelAiTask(key)} />}
      {error && <Notice tone="removed">{error}</Notice>}
      {data && (
        <article className="appear space-y-4 border-t border-edge pt-4">
          <div className="flex items-center gap-2">
            <p
              className="min-w-0 flex-1 truncate font-mono text-xs text-faint"
              title={data.savedTo}
            >
              Saved to {data.savedTo}
            </p>
            <Button icon={Copy} onClick={() => void copyText(data.markdown)}>
              Copy
            </Button>
          </div>
          <Markdown text={data.markdown} />
        </article>
      )}
    </div>
  );
}
