import ELK from 'elkjs/lib/elk-api.js';
import workerUrl from 'elkjs/lib/elk-worker.min.js?url';
import { createLayout, type Layout } from './layout.ts';

/** The layout runs in a web worker, so the page never freezes. */
export const layout: Layout = createLayout(new ELK({ workerUrl }));
