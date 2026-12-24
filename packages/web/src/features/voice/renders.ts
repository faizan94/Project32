/** Longest wait. A page that draws nothing new must not stop the call. */
const LONGEST_MS = 1000;

/** Lets the call wait until the page has drawn a step, so the commands are the new ones. */
export function createRenderWaiter(): { drawn: () => void; next: () => Promise<void> } {
  let waiting: (() => void)[] = [];
  return {
    drawn: () => {
      const ready = waiting;
      waiting = [];
      for (const go of ready) go();
    },
    next: () =>
      new Promise((resolve) => {
        const timer = setTimeout(resolve, LONGEST_MS);
        waiting.push(() => {
          clearTimeout(timer);
          resolve();
        });
      }),
  };
}
