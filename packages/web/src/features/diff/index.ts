import type { Feature } from '../../plugins/types.ts';
import { CodePanel } from './CodePanel.tsx';

/** Shows the changed lines of files. */
export const diff: Feature = {
  id: 'diff',
  parts: [{ id: 'diff-code', slot: 'code', Component: CodePanel }],
};
