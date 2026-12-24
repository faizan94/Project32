import type { Feature } from '../../plugins/types.ts';
import { Palette } from './Palette.tsx';
import { PaletteButton } from './PaletteButton.tsx';

export const commandPalette: Feature = {
  id: 'command-palette',
  parts: [
    { id: 'palette-button', slot: 'top-right', order: 10, Component: PaletteButton },
    { id: 'palette', slot: 'overlay', Component: Palette },
  ],
};
