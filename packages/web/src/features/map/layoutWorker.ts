import ELK from 'elkjs/lib/elk-api.js';
import workerUrl from 'elkjs/lib/elk-worker.min.js?url';
import { createLayout, type Layout } from './layout.ts';
import { remembered } from './remember.ts';
import { restartable } from './restart.ts';

/** Starting the worker takes seconds on a busy computer. After this the map shows plain rows. */
const LONGEST_MS = 6000;

/** The layout runs in a web worker, so the page never freezes. */
const inWorker: Layout = restartable((onCrash) => {
  const elk = new ELK({
    workerFactory: () => {
      const worker = new Worker(workerUrl);
      worker.addEventListener('error', (event) =>
        onCrash(new Error(event.message || 'The layout stopped.')),
      );
      return worker;
    },
  });
  return { layout: createLayout(elk), stop: () => elk.terminateWorker() };
}, LONGEST_MS);

export const layout: Layout = remembered(inWorker, window.sessionStorage);

// Loads the library while the code is still being read, so the first map shows sooner.
void inWorker({ shape: 'wide', boxes: [{ id: 'a', width: 1, height: 1 }], lines: [] }).catch(
  () => undefined,
);
