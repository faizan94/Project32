import clsx from 'clsx';
import { Check, ChevronDown, Sparkles } from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { useModels } from '../../api/queries.ts';
import { AiOff } from '../../design/AiOff.tsx';
import { Button } from '../../design/Button.tsx';
import { Popover } from '../../design/Popover.tsx';
import { useSettings } from '../../state/settings.ts';

export function ModelPicker() {
  const { data, isPending, refetch, isFetching } = useModels();
  const { ready, reason, model } = useAi();
  const current = data?.models.find(({ id }) => id === model);
  const label = isPending ? 'AI' : ready ? (current?.name ?? 'AI') : 'AI is off';
  return (
    <Popover
      align="right"
      trigger={({ open, toggle }) => (
        <Button
          variant="ghost"
          aria-expanded={open}
          aria-label={`AI model: ${label}`}
          onClick={toggle}
        >
          <Sparkles size={14} className={clsx(ready ? 'text-accent' : 'text-faint')} aria-hidden />
          {label}
          <ChevronDown size={13} aria-hidden />
        </Button>
      )}
    >
      {(close) => (
        <div className="space-y-1">
          {reason && (
            <div className="space-y-2 pb-1">
              <AiOff reason={reason} />
              <p className="px-1.5 text-xs text-faint">
                Everything except the AI answers works without it.
              </p>
              <Button className="ml-1.5" disabled={isFetching} onClick={() => void refetch()}>
                {isFetching ? 'Checking' : 'Check again'}
              </Button>
            </div>
          )}
          {data?.models.map(({ id, name, paid }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === model}
              onClick={() => {
                useSettings.setState({ model: id });
                close();
              }}
              className="flex h-8 w-full items-center gap-2 rounded-control px-2.5 text-left transition-colors hover:bg-hover"
            >
              <span className="flex-1">{name}</span>
              {paid && <span className="text-xs text-changed">may cost extra</span>}
              {id === model && <Check size={14} className="text-accent" aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
