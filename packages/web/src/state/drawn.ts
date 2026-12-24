import { create } from 'zustand';

/** How much of one version of a changed file was on screen. */
export interface Drawn {
  fingerprint: string;
  /** How many changed parts it has. */
  total: number;
  /** The numbers of the parts that were in view. */
  seen: ReadonlySet<number>;
  /** The content cannot be shown, so there is nothing to see. */
  locked: boolean;
  /** The text may hide changes. Then the person also says that they checked it another way. */
  inexact: boolean;
  checked: boolean;
}

/** What was on screen last for each changed file, by drawnKey. */
export const useDrawn = create<Record<string, Drawn>>(() => ({}));

export const drawnKey = (reviewId: string, path: string): string => `${reviewId}|${path}`;

/** Call when a change is on the page. Parts seen before still count when the code is the same. */
export function markDrawn(
  key: string,
  patch: Pick<Drawn, 'fingerprint' | 'total' | 'locked' | 'inexact'>,
): void {
  const before = useDrawn.getState()[key];
  const { seen, checked } =
    before?.fingerprint === patch.fingerprint
      ? before
      : { seen: new Set<number>(), checked: false };
  useDrawn.setState({ [key]: { ...patch, seen, checked } });
}

/** What the person ticks for a text that may hide changes. */
export const CHECKED = 'I checked this file another way';

export function setChecked(key: string, fingerprint: string, checked: boolean): void {
  const drawn = useDrawn.getState()[key];
  if (drawn?.fingerprint === fingerprint) useDrawn.setState({ [key]: { ...drawn, checked } });
}

/** Call when parts of the change came into view. */
export function markParts(key: string, fingerprint: string, parts: number[]): void {
  const drawn = useDrawn.getState()[key];
  if (drawn?.fingerprint !== fingerprint || parts.every((part) => drawn.seen.has(part))) return;
  useDrawn.setState({ [key]: { ...drawn, seen: new Set([...drawn.seen, ...parts]) } });
}

export const hasUnseen = ({ total, seen }: Drawn): boolean => seen.size < total;

/** Everything a verdict needs. */
export const isAllSeen = (drawn: Drawn): boolean =>
  !drawn.locked && !hasUnseen(drawn) && (!drawn.inexact || drawn.checked);

/** The change that is asked to scroll to its next unseen part, by drawnKey. */
export const useJump = create<{ key: string | null }>(() => ({ key: null }));
export const jumpToUnseen = (key: string | null): void => useJump.setState({ key });
