import { Sparkles } from 'lucide-react';
import { useModels } from '../../api/queries.ts';
import type { Action, Feature } from '../../plugins/types.ts';
import { useSettings } from '../../state/settings.ts';
import { ModelPicker } from './ModelPicker.tsx';

function useModelActions(): Action[] {
  const { data } = useModels();
  return (data?.models ?? []).map(({ id, name, paid }) => ({
    id: `model-${id}`,
    title: `Use ${name}`,
    group: 'AI model',
    keywords: `pick switch model ${id}`,
    icon: Sparkles,
    ...(paid ? { hint: 'may cost extra', askFirst: `Use ${name}? It may cost extra.` } : {}),
    run: () => void useSettings.setState({ model: id }),
  }));
}

export const model: Feature = {
  id: 'model',
  parts: [{ id: 'model-picker', slot: 'top-right', order: 50, Component: ModelPicker }],
  useActions: useModelActions,
};
