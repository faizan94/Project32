import { change } from '../features/change/index.ts';
import { code } from '../features/code/index.ts';
import { commandPalette } from '../features/command-palette/index.ts';
import { diff } from '../features/diff/index.ts';
import { home } from '../features/home/index.ts';
import { map } from '../features/map/index.ts';
import { model } from '../features/model/index.ts';
import { notes } from '../features/notes/index.ts';
import { parts } from '../features/parts/index.ts';
import { projects } from '../features/projects/index.ts';
import { snapshots } from '../features/snapshots/index.ts';
import { theme } from '../features/theme/index.ts';
import { voice } from '../features/voice/index.ts';
import type { Feature } from '../plugins/types.ts';

/** Every feature in the app. Remove a line and its folder to remove the feature. */
export const features: Feature[] = [
  projects,
  map,
  change,
  snapshots,
  home,
  parts,
  code,
  diff,
  notes,
  model,
  theme,
  voice,
  commandPalette,
];
