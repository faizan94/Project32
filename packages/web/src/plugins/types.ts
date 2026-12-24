import type { Box } from '@p32/core';
import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import type { Tone } from '../design/tone.ts';
import type { Target, Workspace } from '../state/workspace.ts';

export interface ToolProps {
  target: Target;
  workspace: Workspace;
}

/** A tab in the inspector. */
export interface Tool {
  id: string;
  title: string;
  icon: LucideIcon;
  /** Lower comes first. The first tool that fits is open by default. */
  order: number;
  when: (props: ToolProps) => boolean;
  Panel: ComponentType<ToolProps>;
}

/** Something the person can run from the command palette or by voice. */
export interface Action {
  id: string;
  title: string;
  group: string;
  keywords?: string;
  /** Faint text after the title, such as a path. Also searched. */
  detail?: string;
  icon?: LucideIcon;
  /** Short text on the right, such as a key. */
  hint?: string;
  /** Other ways to say it on a call. One that ends in '...' passes on what is said after it. */
  phrases?: string[];
  /** Set when it goes to a box. */
  boxId?: string;
  /** Asked before it runs on a call, for steps that count or cost money. */
  askFirst?: string;
  /** Goes into the review record. On a call only its exact phrases start it, never its title. */
  strict?: boolean;
  /** Closes, reopens or deletes a review. The server drops it when an AI answer picks it. */
  danger?: boolean;
  /** Only in the palette, such as deleting, or because there are many alike. */
  notOnCall?: boolean;
  /** May give the text to say on a call. Without it the title is said. */
  run: (said?: string) => string | void;
}

/** A small sign on a box in the map. */
export interface Mark {
  id: string;
  label: string;
  icon: LucideIcon;
  tone: Tone;
}

export interface Marks {
  /** Signs by box id. */
  signs: Record<string, Mark[]>;
  /** Boxes to point out. The others are dimmed. */
  highlight?: string[];
  /** Of these, the ones with a failed example. */
  failed?: string[];
}

/** Named places in the page, and what a part gets when it is drawn there. */
export interface SlotProps {
  'top-left': object;
  'top-center': object;
  'top-right': object;
  /** A row between the top bar and the page. */
  banner: object;
  /** Left of the map while no change is open. Drawn when the map is loaded. */
  home: object;
  /** The whole page while a change is open. Drawn when its map is loaded. */
  change: object;
  /** Always there, at the bottom of the page. */
  talk: object;
  /** The changed lines of these files, in the open change. */
  code: { paths: string[] };
  /**
   * The parts of the product, to look at only: these light up, those with a failed example red.
   * Brings its own height. In a narrow window it is one line of names with "Show map".
   */
  'parts-map': { partIds: string[]; failed: string[] };
  /** Left column of the old review screen. */
  side: object;
  /** Center of the page. Drawn when the map is loaded. */
  main: object;
  /** On top of the map. Drawn when the map is loaded. */
  canvas: object;
  /** Below the name of the selected box or line. */
  'inspector-actions': ToolProps;
  /** Below the open inspector tab. */
  'inspector-footer': ToolProps;
  /** Next to the name of a changed file. */
  'file-actions': { path: string };
  /** Next to a text box. Gives spoken text. */
  dictation: { onText: (text: string) => void };
  /** Dialogs, key listeners and other parts without a fixed place. */
  overlay: object;
}
export type SlotName = keyof SlotProps;

export type Part = {
  [S in SlotName]: { id: string; slot: S; order?: number; Component: ComponentType<SlotProps[S]> };
}[SlotName];

/** Everything one feature adds to the app. The shell knows only this shape. */
export interface Feature {
  id: string;
  tools?: Tool[];
  parts?: Part[];
  /** A hook. Runs while the command palette is open or a call is on. */
  useActions?: () => Action[];
  /** A hook. Gets the boxes on screen. */
  useMarks?: (boxes: Box[]) => Marks;
}
