import type { Feature } from '../../plugins/types.ts';
import { MicButton } from './MicButton.tsx';

export const voice: Feature = {
  id: 'voice',
  parts: [{ id: 'mic', slot: 'dictation', Component: MicButton }],
};
