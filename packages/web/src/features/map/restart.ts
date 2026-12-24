import type { Layout } from './layout.ts';

export interface Running {
  layout: Layout;
  stop: () => void;
}

/**
 * A crashed or stuck worker never answers. This makes that an error for every layout that waits,
 * and starts a new worker for the next one.
 */
export function restartable(
  start: (onCrash: (error: Error) => void) => Running,
  longest: number,
): Layout {
  let running: (Running & { crash: Promise<never>; fail: (error: Error) => void }) | null = null;
  const begin = () => {
    const { promise: crash, reject } = Promise.withResolvers<never>();
    // Also when no layout waits, a crash must not be an unhandled error.
    crash.catch(() => undefined);
    const fail = (error: Error) => {
      if (running === mine) running = null;
      mine.stop();
      reject(error);
    };
    const mine = { ...start(fail), crash, fail };
    return mine;
  };
  return async (input) => {
    const mine = (running ??= begin());
    const timer = setTimeout(() => mine.fail(new Error('The layout took too long.')), longest);
    try {
      return await Promise.race([mine.layout(input), mine.crash]);
    } finally {
      clearTimeout(timer);
    }
  };
}
