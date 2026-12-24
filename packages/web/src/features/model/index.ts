import { Check, RefreshCw, Sparkles } from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { useModels } from '../../api/queries.ts';
import type { Action, Feature } from '../../plugins/types.ts';
import { useSettings } from '../../state/settings.ts';

const group = 'AI model';

/** Which AI answers. The one in use has a check mark. */
function useModelActions(): Action[] {
  const { data, refetch } = useModels();
  const { ready, reason, model: current } = useAi();
  const check: Action = {
    id: 'check-ai',
    title: 'AI is off. Check again',
    group,
    keywords: 'claude model login',
    icon: RefreshCw,
    detail: reason,
    run: () => void refetch(),
  };
  const models = (data?.models ?? []).map(({ id, name, paid }): Action => {
    const hint = [id === current && 'in use', paid && 'may cost extra'].filter(Boolean).join(', ');
    return {
      id: `model-${id}`,
      title: `Use ${name}`,
      group,
      keywords: `pick switch model ${id}`,
      icon: id === current ? Check : Sparkles,
      ...(hint ? { hint } : {}),
      ...(paid ? { askFirst: `Use ${name}? It may cost extra.` } : {}),
      run: () => void useSettings.setState({ model: id }),
    };
  });
  return [...(!ready && reason ? [check] : []), ...models];
}

export const model: Feature = { id: 'model', useActions: useModelActions };
