import { create } from 'zustand';
import { useSettings } from '../state/settings.ts';
import { errorText } from './client.ts';
import { queryClient, useModels } from './queries.ts';

export interface AiStatus {
  ready: boolean;
  /** Why it cannot be used. Empty when it can, or while loading. */
  reason: string;
  model: string | undefined;
}

/** Whether the AI can be used now, and the model the person picked. */
export function useAi(): AiStatus {
  const picked = useSettings((state) => state.model);
  const { data, error } = useModels();
  const known = data?.models.some((model) => model.id === picked) ?? false;
  return {
    ready: data?.available ?? false,
    reason: error
      ? errorText(error)
      : data && !data.available
        ? (data.reason ?? 'The AI is not available.')
        : '',
    model: known && picked ? picked : data?.defaultModel,
  };
}

export interface AiTask<T> {
  running: boolean;
  data?: T | undefined;
  error?: string | undefined;
}

const useTasks = create<Record<string, AiTask<unknown>>>(() => ({}));
const controllers = new Map<string, AbortController>();

/** Runs a long AI call. The answer stays in memory, so the person can click elsewhere meanwhile. */
export async function startAiTask<T>(
  key: string,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<void> {
  controllers.get(key)?.abort();
  const controller = new AbortController();
  controllers.set(key, controller);
  const update = (task: AiTask<unknown>) => {
    if (controllers.get(key) === controller) {
      useTasks.setState((tasks) => ({ [key]: { ...tasks[key], ...task } }));
    }
  };
  update({ running: true, error: undefined });
  try {
    update({ running: false, data: await run(controller.signal) });
    // The server may write the call in the review log.
    void queryClient.invalidateQueries({ queryKey: ['review'] });
  } catch (error) {
    update({ running: false, error: controller.signal.aborted ? undefined : errorText(error) });
  }
}

export const cancelAiTask = (key: string): void => controllers.get(key)?.abort();

const idle = { running: false };

/** A long step on a change. The page that starts it and a list that shows it use the same key. */
export type ReviewStep = 'points' | 'examples' | 'runs';
export const reviewStepKey = (step: ReviewStep, reviewId: string): string => `${step}|${reviewId}`;

export function useAiTask<T>(key: string): AiTask<T> {
  // The key decides the type of the answer. Each feature uses its own key prefix.
  return (useTasks((tasks) => tasks[key]) as AiTask<T> | undefined) ?? idle;
}
